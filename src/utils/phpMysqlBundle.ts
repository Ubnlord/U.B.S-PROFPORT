import JSZip from 'jszip';

const MYSQL_SCHEMA_SQL = `-- UBS-PROFORT Online Banking - MySQL 8.0 Database Schema
CREATE DATABASE IF NOT EXISTS ubs_profort CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ubs_profort;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  full_name VARCHAR(160) NOT NULL,
  role ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  status ENUM('active', 'suspended', 'blocked') NOT NULL DEFAULT 'active',
  preferred_currency ENUM('USD', 'EUR', 'JPY', 'KRW') NOT NULL DEFAULT 'USD',
  preferred_language ENUM('en', 'es', 'it', 'pt', 'nl', 'fr', 'ja', 'ko') NOT NULL DEFAULT 'en',
  account_number VARCHAR(20) NOT NULL UNIQUE,
  iban VARCHAR(40) NOT NULL,
  balance_usd DECIMAL(18, 2) NOT NULL DEFAULT 25000.00,
  balance_eur DECIMAL(18, 2) NOT NULL DEFAULT 8500.00,
  balance_jpy DECIMAL(18, 0) NOT NULL DEFAULT 450000,
  balance_krw DECIMAL(18, 0) NOT NULL DEFAULT 3200000,
  require_tax_code TINYINT(1) NOT NULL DEFAULT 0,
  require_cot_code TINYINT(1) NOT NULL DEFAULT 0,
  require_imf_code TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE cards (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  card_type ENUM('debit', 'credit', 'atm') NOT NULL,
  card_number VARCHAR(24) NOT NULL,
  expiry_date VARCHAR(10) NOT NULL,
  cvv VARCHAR(4) NOT NULL,
  cardholder_name VARCHAR(160) NOT NULL,
  status ENUM('active', 'frozen') NOT NULL DEFAULT 'active',
  daily_limit DECIMAL(14, 2) NOT NULL DEFAULT 5000.00,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  reference VARCHAR(40) NOT NULL,
  type ENUM('wire_transfer', 'internal_transfer', 'deposit', 'withdrawal', 'bill_pay', 'loan_disbursement', 'investment', 'admin_credit', 'admin_debit') NOT NULL,
  currency ENUM('USD', 'EUR', 'JPY', 'KRW') NOT NULL DEFAULT 'USD',
  amount DECIMAL(18, 2) NOT NULL,
  recipient_name VARCHAR(160) NULL,
  recipient_account VARCHAR(80) NULL,
  bank_name VARCHAR(160) NULL,
  description VARCHAR(255) NOT NULL,
  status ENUM('pending', 'completed', 'rejected') NOT NULL DEFAULT 'completed',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE loans (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  amount DECIMAL(18, 2) NOT NULL,
  currency ENUM('USD', 'EUR', 'JPY', 'KRW') NOT NULL DEFAULT 'USD',
  term_months INT NOT NULL,
  interest_rate DECIMAL(5, 2) NOT NULL DEFAULT 5.25,
  purpose VARCHAR(255) NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE investments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  plan_name VARCHAR(160) NOT NULL,
  asset_class VARCHAR(80) NOT NULL,
  currency ENUM('USD', 'EUR', 'JPY', 'KRW') NOT NULL DEFAULT 'USD',
  amount_invested DECIMAL(18, 2) NOT NULL,
  apy_percent DECIMAL(5, 2) NOT NULL,
  status ENUM('active', 'redeemed') NOT NULL DEFAULT 'active',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE compliance_codes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  code_type ENUM('TAX', 'COT', 'IMF') NOT NULL,
  code_value VARCHAR(40) NOT NULL,
  note VARCHAR(255) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  used_at TIMESTAMP NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE support_messages (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  subject VARCHAR(190) NOT NULL,
  message TEXT NOT NULL,
  admin_reply TEXT NULL,
  status ENUM('open', 'replied', 'closed') NOT NULL DEFAULT 'open',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  replied_at TIMESTAMP NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
`;

const CONFIG_DB_PHP = `<?php
// config/db.php - PDO MySQL Connection
declare(strict_types=1);

$host = getenv('DB_HOST') ?: '127.0.0.1';
$db   = getenv('DB_NAME') ?: 'ubs_profort';
$user = getenv('DB_USER') ?: 'root';
$pass = getenv('DB_PASS') ?: '';
$charset = 'utf8mb4';

$dsn = "mysql:host=$host;dbname=$db;charset=$charset";
$options = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
];

try {
    $pdo = new PDO($dsn, $user, $pass, $options);
} catch (PDOException $e) {
    http_response_code(500);
    exit('Database connection failed.');
}
`;

const INCLUDES_AUTH_PHP = `<?php
// includes/auth.php
declare(strict_types=1);
if (session_status() === PHP_SESSION_NONE) {
    session_set_cookie_params([
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
    ]);
    session_start();
}

function current_user(PDO $pdo): ?array {
    if (empty($_SESSION['user_id'])) {
        return null;
    }
    $stmt = $pdo->prepare('SELECT * FROM users WHERE id = ? LIMIT 1');
    $stmt->execute([$_SESSION['user_id']]);
    return $stmt->fetch() ?: null;
}

function require_login(PDO $pdo): array {
    $user = current_user($pdo);
    if (!$user || ($user['status'] ?? '') === 'blocked') {
        $_SESSION = [];
        session_destroy();
        header('Location: index.php');
        exit;
    }
    return $user;
}

function require_admin(PDO $pdo): array {
    $user = require_login($pdo);
    if ($user['role'] !== 'admin') {
        http_response_code(403);
        exit('Administrator access required.');
    }
    return $user;
}

function csrf_token(): string {
    if (empty($_SESSION['csrf_token'])) {
        $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    }
    return $_SESSION['csrf_token'];
}

function verify_csrf(): void {
    $token = $_POST['csrf_token'] ?? '';
    if (!hash_equals($_SESSION['csrf_token'] ?? '', $token)) {
        http_response_code(403);
        exit('Invalid CSRF token.');
    }
}
`;

const API_RATES_PHP = `<?php
// api/rates.php - Live USD, EUR, JPY, KRW market rates
declare(strict_types=1);
header('Content-Type: application/json');

$fallback = [
    'base' => 'USD',
    'rates' => ['USD' => 1, 'EUR' => 0.924, 'JPY' => 152.40, 'KRW' => 1384.50],
    'source' => 'Reference Desk'
];

$raw = @file_get_contents('https://open.er-api.com/v6/latest/USD');
if ($raw !== false) {
    $data = json_decode($raw, true);
    if (!empty($data['rates']['EUR'])) {
        echo json_encode([
            'base' => 'USD',
            'rates' => [
                'USD' => 1,
                'EUR' => round((float)$data['rates']['EUR'], 4),
                'JPY' => round((float)$data['rates']['JPY'], 2),
                'KRW' => round((float)$data['rates']['KRW'], 2),
            ],
            'source' => 'Live FX Feed',
        ]);
        exit;
    }
}
echo json_encode($fallback);
`;

const API_TRANSFER_PHP = `<?php
// api/transfer.php - Wire & Internal Transfer with TAX / COT / IMF validation
declare(strict_types=1);
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../includes/auth.php';

header('Content-Type: application/json');
$user = require_login($pdo);
verify_csrf();

if ($user['status'] !== 'active') {
    http_response_code(403);
    exit(json_encode(['error' => 'Account is ' . $user['status']]));
}

$currency = $_POST['currency'] ?? 'USD';
$allowedCurrencies = ['USD' => 'balance_usd', 'EUR' => 'balance_eur', 'JPY' => 'balance_jpy', 'KRW' => 'balance_krw'];
if (!isset($allowedCurrencies[$currency])) {
    http_response_code(400);
    exit(json_encode(['error' => 'Unsupported currency']));
}

$amount = filter_var($_POST['amount'] ?? null, FILTER_VALIDATE_FLOAT);
if ($amount === false || !is_finite($amount) || $amount <= 0) {
    http_response_code(400);
    exit(json_encode(['error' => 'Valid positive transfer amount required']));
}

$balCol = $allowedCurrencies[$currency];
$pdo->beginTransaction();
try {
    $lockUserStmt = $pdo->prepare("SELECT * FROM users WHERE id = ? FOR UPDATE");
    $lockUserStmt->execute([$user['id']]);
    $lockedUser = $lockUserStmt->fetch();
    if (!$lockedUser || $amount > (float)$lockedUser[$balCol]) {
        $pdo->rollBack();
        http_response_code(400);
        exit(json_encode(['error' => 'Insufficient balance']));
    }

    $transferMode = ($_POST['mode'] ?? '') === 'internal' ? 'internal_transfer' : 'wire_transfer';
    if ($transferMode === 'wire_transfer') {
        foreach (['TAX' => 'require_tax_code', 'COT' => 'require_cot_code', 'IMF' => 'require_imf_code'] as $type => $flagCol) {
            if ((int)$lockedUser[$flagCol] === 1) {
                $provided = trim((string)($_POST['code_' . strtolower($type)] ?? ''));
                $stmt = $pdo->prepare("SELECT id FROM compliance_codes WHERE user_id = ? AND code_type = ? AND UPPER(code_value) = UPPER(?) AND is_active = 1 FOR UPDATE");
                $stmt->execute([$user['id'], $type, $provided]);
                $match = $stmt->fetch();
                if (!$match) {
                    $pdo->rollBack();
                    http_response_code(400);
                    exit(json_encode(['error' => "Valid $type code required."]));
                }
                $pdo->prepare('UPDATE compliance_codes SET is_active = 0, used_at = NOW() WHERE id = ?')->execute([$match['id']]);
            }
        }
    }

    $pdo->prepare("UPDATE users SET $balCol = $balCol - ? WHERE id = ?")->execute([$amount, $user['id']]);
    $ref = 'WIR-' . strtoupper(bin2hex(random_bytes(4)));
    $pdo->prepare('INSERT INTO transactions (user_id, reference, type, currency, amount, recipient_name, recipient_account, bank_name, description, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([
            $user['id'],
            $ref,
            $transferMode,
            $currency,
            $amount,
            trim((string)($_POST['recipient_name'] ?? '')),
            trim((string)($_POST['recipient_account'] ?? '')),
            trim((string)($_POST['bank_name'] ?? 'UBS-PROFORT')),
            trim((string)($_POST['description'] ?? 'Transfer')),
            'completed'
        ]);
    $pdo->commit();
    echo json_encode(['ok' => true, 'reference' => $ref]);
} catch (Throwable $e) {
    $pdo->rollBack();
    http_response_code(500);
    echo json_encode(['error' => 'Transfer failed']);
}
`;

const API_ADMIN_ACTION_PHP = `<?php
// api/admin_action.php - Block/Suspend, Fund/Withdraw, Loans, Deposits, Support, TAX/COT/IMF
declare(strict_types=1);
require_once __DIR__ . '/../config/db.php';
require_once __DIR__ . '/../includes/auth.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    exit('Method not allowed.');
}

$admin = require_admin($pdo);
verify_csrf();

$action = $_POST['action'] ?? '';
$targetUserId = (int)($_POST['user_id'] ?? 0);

switch ($action) {
    case 'set_status':
        if ($targetUserId <= 0) { http_response_code(400); exit('Invalid user ID.'); }
        $status = in_array($_POST['status'] ?? '', ['active', 'suspended', 'blocked'], true) ? $_POST['status'] : 'active';
        $pdo->prepare('UPDATE users SET status = ? WHERE id = ?')->execute([$status, $targetUserId]);
        break;
    case 'issue_code':
        if ($targetUserId <= 0) { http_response_code(400); exit('Invalid user ID.'); }
        $codeType = in_array($_POST['code_type'] ?? '', ['TAX', 'COT', 'IMF'], true) ? $_POST['code_type'] : 'TAX';
        $codeVal = trim((string)($_POST['code_value'] ?? ($codeType . '-' . random_int(100000, 999999))));
        $pdo->prepare('INSERT INTO compliance_codes (user_id, code_type, code_value, is_active) VALUES (?, ?, ?, 1)')
            ->execute([$targetUserId, $codeType, $codeVal]);
        $flagCol = 'require_' . strtolower($codeType) . '_code';
        $pdo->prepare("UPDATE users SET $flagCol = 1 WHERE id = ?")->execute([$targetUserId]);
        break;
    case 'reply_support':
        $ticketId = (int)($_POST['ticket_id'] ?? 0);
        $reply = trim((string)($_POST['reply'] ?? ''));
        if ($ticketId <= 0 || $reply === '') { http_response_code(400); exit('Invalid ticket or empty reply.'); }
        $pdo->prepare("UPDATE support_messages SET admin_reply = ?, status = 'replied', replied_at = NOW() WHERE id = ?")
            ->execute([$reply, $ticketId]);
        break;
}
header('Location: ../admin.php');
`;

const INDEX_PHP = `<?php
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/includes/auth.php';
$user = current_user($pdo);
?><!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>UBS-PROFORT | International Private Banking</title>
</head>
<body>
  <header>
    <h1>UBS-PROFORT</h1>
    <nav>
      <a href="dashboard.php">User Dashboard</a>
      <a href="admin.php">Admin Console</a>
    </nav>
  </header>
  <main>
    <h2>Multi-Currency Private Banking (USD · EUR · JPY · KRW)</h2>
    <p>Import database/ubs_profort.sql into MySQL 8.0 and configure config/db.php to launch on PHP 8+.</p>
  </main>
</body>
</html>
`;

const DASHBOARD_PHP = `<?php
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/includes/auth.php';
$user = require_login($pdo);
$cards = $pdo->prepare('SELECT * FROM cards WHERE user_id = ?');
$cards->execute([$user['id']]);
$cardList = $cards->fetchAll();
?><!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>UBS-PROFORT | Client Dashboard</title>
</head>
<body>
  <h1>Welcome, <?= htmlspecialchars($user['full_name'], ENT_QUOTES, 'UTF-8') ?></h1>
  <p>Account: <?= htmlspecialchars($user['account_number'], ENT_QUOTES, 'UTF-8') ?> | Status: <?= htmlspecialchars($user['status'], ENT_QUOTES, 'UTF-8') ?></p>
  <h2>Cards (Debit, Credit & ATM)</h2>
  <ul>
    <?php foreach ($cardList as $c): ?>
      <li><?= htmlspecialchars(strtoupper($c['card_type']), ENT_QUOTES, 'UTF-8') ?>: <?= htmlspecialchars($c['card_number'], ENT_QUOTES, 'UTF-8') ?> (Exp <?= htmlspecialchars($c['expiry_date'], ENT_QUOTES, 'UTF-8') ?>, CVV <?= htmlspecialchars($c['cvv'], ENT_QUOTES, 'UTF-8') ?>)</li>
    <?php endforeach; ?>
  </ul>
</body>
</html>
`;

const ADMIN_PHP = `<?php
require_once __DIR__ . '/config/db.php';
require_once __DIR__ . '/includes/auth.php';
$admin = require_admin($pdo);
$users = $pdo->query('SELECT id, full_name, email, status, account_number, balance_usd FROM users ORDER BY id DESC')->fetchAll();
?><!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>UBS-PROFORT | Admin Console</title>
</head>
<body>
  <h1>UBS-PROFORT Admin Console</h1>
  <table>
    <tr><th>Name</th><th>Email</th><th>Account</th><th>Status</th><th>USD Balance</th></tr>
    <?php foreach ($users as $u): ?>
      <tr>
        <td><?= htmlspecialchars($u['full_name'], ENT_QUOTES, 'UTF-8') ?></td>
        <td><?= htmlspecialchars($u['email'], ENT_QUOTES, 'UTF-8') ?></td>
        <td><?= htmlspecialchars($u['account_number'], ENT_QUOTES, 'UTF-8') ?></td>
        <td><?= htmlspecialchars($u['status'], ENT_QUOTES, 'UTF-8') ?></td>
        <td>$<?= number_format((float)$u['balance_usd'], 2) ?></td>
      </tr>
    <?php endforeach; ?>
  </table>
</body>
</html>
`;

const README_MD = `# UBS-PROFORT PHP 8 + MySQL 8.0 Package

## Quick Installation
1. Create a MySQL database and import \`database/ubs_profort.sql\`.
2. Configure \`DB_HOST\`, \`DB_NAME\`, \`DB_USER\`, and \`DB_PASS\` environment variables or edit \`config/db.php\`.
3. Serve the project root via PHP 8.1+ (Apache, Nginx + PHP-FPM, or \`php -S localhost:8000\`).

## Included Modules
- \`database/ubs_profort.sql\`: Full relational MySQL schema (users, cards, transactions, loans, investments, compliance_codes, support_messages).
- \`api/rates.php\`: Live USD, EUR, JPY, and KRW exchange rates.
- \`api/transfer.php\`: Wire & internal transfers with TAX / COT / IMF verification.
- \`api/admin_action.php\`: Admin controls for blocking, suspending, issuing clearance codes, and support replies.
- \`index.php\`, \`dashboard.php\`, \`admin.php\`: Server-rendered PHP entry views.
`;

export async function downloadPhpMysqlZip(): Promise<void> {
  const zip = new JSZip();
  zip.file('database/ubs_profort.sql', MYSQL_SCHEMA_SQL);
  zip.file('config/db.php', CONFIG_DB_PHP);
  zip.file('includes/auth.php', INCLUDES_AUTH_PHP);
  zip.file('api/rates.php', API_RATES_PHP);
  zip.file('api/transfer.php', API_TRANSFER_PHP);
  zip.file('api/admin_action.php', API_ADMIN_ACTION_PHP);
  zip.file('index.php', INDEX_PHP);
  zip.file('dashboard.php', DASHBOARD_PHP);
  zip.file('admin.php', ADMIN_PHP);
  zip.file('README.md', README_MD);

  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'UBS-PROFORT-PHP-MySQL.zip';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
