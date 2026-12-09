import { useEffect, useState } from 'react';
import type {
  AdminDashboardPayload,
  ExchangeRateData,
  LanguageCode,
  UserDashboardPayload,
  UserStatus,
} from './types/banking.ts';
import {
  DEFAULT_RATES,
  resolveViewModeFromLocation,
  type AppViewMode,
} from './utils/bankingEngine.ts';
import { getTranslator } from './utils/i18n.ts';
import { HomePage } from './components/HomePage.tsx';
import { CreateAccountView } from './components/CreateAccountView.tsx';
import { ClientLoginView } from './components/ClientLoginView.tsx';
import { AdminLoginView } from './components/AdminLoginView.tsx';
import { UserDashboard } from './components/UserDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';

export default function App() {
  const [viewMode, setViewMode] = useState<AppViewMode>(() =>
    resolveViewModeFromLocation(window.location.pathname, window.location.search)
  );

  const [language, setLanguage] = useState<LanguageCode>('en');
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [ratesData, setRatesData] = useState<ExchangeRateData>({
    base: 'USD',
    rates: DEFAULT_RATES,
    source: 'Reference Market Desk',
    updatedAt: new Date().toISOString(),
  });

  // Session-only memory Bearer tokens (zero browser persistence)
  const [clientToken, setClientToken] = useState<string | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [liveUserPayload, setLiveUserPayload] = useState<UserDashboardPayload | null>(null);
  const [liveAdminPayload, setLiveAdminPayload] = useState<AdminDashboardPayload | null>(null);

  const t = getTranslator(language);

  const navigateToView = (nextView: AppViewMode) => {
    setViewMode(nextView);
    const targetUrl =
      nextView === 'admin'
        ? '/admin'
        : nextView === 'register'
          ? '/?view=register'
          : nextView === 'user'
            ? '/?view=user'
            : '/';
    if (`${window.location.pathname}${window.location.search}` !== targetUrl) {
      window.history.pushState({}, '', targetUrl);
    }
  };

  useEffect(() => {
    const onPopState = () => {
      setViewMode(resolveViewModeFromLocation(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    fetch('/api/rates')
      .then((r) => r.json())
      .then((data: ExchangeRateData) => {
        if (active && data?.rates) {
          setRatesData(data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const authedRequest = async (
    token: string | null,
    url: string,
    method: 'POST' | 'PATCH',
    body: unknown
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!token) return { ok: false, error: 'Authentication required. Please sign in.' };
    try {
      const resp = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });
      const json = (await resp.json()) as {
        error?: string;
        dashboard?: UserDashboardPayload;
        overview?: AdminDashboardPayload;
      };
      if (!resp.ok) {
        if (resp.status === 401) {
          if (token === clientToken) {
            setClientToken(null);
            setLiveUserPayload(null);
          } else if (token === adminToken) {
            setAdminToken(null);
            setLiveAdminPayload(null);
          }
        }
        return { ok: false, error: json.error || 'Request failed' };
      }
      if (json.dashboard) {
        setLiveUserPayload(json.dashboard);
      }
      if (json.overview) {
        setLiveAdminPayload(json.overview);
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Network error. Please retry.' };
    }
  };

  const handleChangeLanguage = async (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (clientToken) {
      await authedRequest(clientToken, '/api/me/preferences', 'PATCH', {
        preferredLanguage: nextLang,
      });
    }
  };

  const handleClientLogout = () => {
    setClientToken(null);
    setLiveUserPayload(null);
    navigateToView('home');
  };

  const handleAdminLogout = () => {
    setAdminToken(null);
    setLiveAdminPayload(null);
    navigateToView('home');
  };

  if (viewMode === 'home') {
    return (
      <HomePage
        t={t}
        language={language}
        onChangeLanguage={handleChangeLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        ratesData={ratesData}
        onOpenClientPortal={() => navigateToView('user')}
        onOpenCreateAccount={() => navigateToView('register')}
      />
    );
  }

  if (viewMode === 'register') {
    return (
      <CreateAccountView
        t={t}
        language={language}
        onChangeLanguage={handleChangeLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onBackHome={() => navigateToView('home')}
        onOpenClientLogin={() => navigateToView('user')}
        onSubmitCreateAccount={async (payload) => {
          setLanguage(payload.preferredLanguage);
          try {
            const resp = await fetch('/api/accounts/register', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const json = (await resp.json()) as {
              error?: string;
              token?: string;
              dashboard?: UserDashboardPayload;
            };
            if (!resp.ok || !json.token || !json.dashboard) {
              return { ok: false, error: json.error || 'Failed to create account.' };
            }
            setClientToken(json.token);
            setLiveUserPayload(json.dashboard);
            navigateToView('user');
            return { ok: true };
          } catch {
            return { ok: false, error: 'Unable to reach registration desk.' };
          }
        }}
      />
    );
  }

  if (viewMode === 'admin') {
    if (!adminToken || !liveAdminPayload) {
      return (
        <AdminLoginView
          t={t}
          language={language}
          onChangeLanguage={handleChangeLanguage}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((d) => !d)}
          onBackHome={() => navigateToView('home')}
          onClaimAdmin={async (passcode) => {
            try {
              const resp = await fetch('/api/admin/claim', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ passcode }),
              });
              const json = (await resp.json()) as {
                error?: string;
                token?: string;
                overview?: AdminDashboardPayload;
              };
              if (!resp.ok || !json.token || !json.overview) {
                return { ok: false, error: json.error || 'Failed to claim administrator access.' };
              }
              setAdminToken(json.token);
              setLiveAdminPayload(json.overview);
              return { ok: true };
            } catch {
              return { ok: false, error: 'Unable to reach administrator service.' };
            }
          }}
          onAdminLogin={async (passcode) => {
            try {
              const resp = await fetch('/api/admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ passcode }),
              });
              const json = (await resp.json()) as {
                error?: string;
                token?: string;
                overview?: AdminDashboardPayload;
              };
              if (!resp.ok || !json.token || !json.overview) {
                return { ok: false, error: json.error || 'Invalid administrator passcode.' };
              }
              setAdminToken(json.token);
              setLiveAdminPayload(json.overview);
              return { ok: true };
            } catch {
              return { ok: false, error: 'Unable to reach administrator service.' };
            }
          }}
        />
      );
    }

    return (
      <AdminDashboard
        t={t}
        data={liveAdminPayload}
        language={language}
        onChangeLanguage={handleChangeLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onLogout={handleAdminLogout}
        onSwitchToUserDashboard={() => navigateToView('user')}
        onCreateUser={async (payload) =>
          authedRequest(adminToken, '/api/admin/users', 'POST', payload)
        }
        onUpdateStatus={async (userId, status: UserStatus) => {
          await authedRequest(adminToken, `/api/admin/users/${userId}/status`, 'PATCH', {
            status,
          });
        }}
        onAdjustBalance={async (payload) =>
          authedRequest(adminToken, `/api/admin/users/${payload.userId}/balance`, 'POST', payload)
        }
        onUpdateComplianceFlags={async (userId, flags) => {
          await authedRequest(
            adminToken,
            `/api/admin/users/${userId}/compliance-flags`,
            'PATCH',
            flags
          );
        }}
        onChargeCompliance={async (payload) =>
          authedRequest(adminToken, '/api/admin/compliance-charges', 'POST', payload)
        }
        onConfirmCompliancePayment={async (codeId, decision) =>
          authedRequest(adminToken, `/api/admin/compliance-codes/${codeId}/payment`, 'PATCH', {
            decision,
          })
        }
        onProcessLoan={async (loanId, decision) => {
          await authedRequest(adminToken, `/api/admin/loans/${loanId}`, 'PATCH', { decision });
        }}
        onProcessTransaction={async (txId, decision) =>
          authedRequest(adminToken, `/api/admin/transactions/${txId}`, 'PATCH', {
            decision,
          })
        }
        onReplySupport={async (ticketId, reply) => {
          await authedRequest(adminToken, `/api/admin/support/${ticketId}/reply`, 'POST', {
            reply,
          });
        }}
        onSendAdminMessage={async (payload) =>
          authedRequest(adminToken, '/api/admin/messages', 'POST', payload)
        }
      />
    );
  }

  // Client Portal Gate: Registered users only
  if (!clientToken || !liveUserPayload) {
    return (
      <ClientLoginView
        t={t}
        language={language}
        onChangeLanguage={handleChangeLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onBackHome={() => navigateToView('home')}
        onOpenCreateAccount={() => navigateToView('register')}
        onLoginSubmit={async ({ email, password }) => {
          try {
            const resp = await fetch('/api/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, password }),
            });
            const json = (await resp.json()) as {
              error?: string;
              token?: string;
              dashboard?: UserDashboardPayload;
            };
            if (!resp.ok || !json.token || !json.dashboard) {
              return { ok: false, error: json.error || 'Invalid email address or password.' };
            }
            setClientToken(json.token);
            setLiveUserPayload(json.dashboard);
            if (json.dashboard.user.preferredLanguage) {
              setLanguage(json.dashboard.user.preferredLanguage as LanguageCode);
            }
            return { ok: true };
          } catch {
            return { ok: false, error: 'Unable to reach sign-in server.' };
          }
        }}
      />
    );
  }

  return (
    <UserDashboard
      t={t}
      data={liveUserPayload}
      ratesData={ratesData}
      language={language}
      onChangeLanguage={handleChangeLanguage}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((d) => !d)}
      onLogout={handleClientLogout}
      onSwitchCurrency={async (targetCurrency) =>
        authedRequest(clientToken, '/api/me/switch-currency', 'POST', { targetCurrency })
      }
      onVerifyClearanceCode={async (codeType, codeValue) =>
        authedRequest(clientToken, '/api/transfers/verify-clearance', 'POST', {
          codeType,
          codeValue,
        })
      }
      onWireTransfer={async (payload) =>
        authedRequest(clientToken, '/api/transfers/wire', 'POST', payload)
      }
      onInternalTransfer={async (payload) =>
        authedRequest(clientToken, '/api/transfers/internal', 'POST', payload)
      }
      onRequestDepositOrWithdraw={async (payload) =>
        authedRequest(clientToken, '/api/transactions/request', 'POST', payload)
      }
      onPayBill={async (payload) => authedRequest(clientToken, '/api/bills', 'POST', payload)}
      onApplyLoan={async (payload) => authedRequest(clientToken, '/api/loans', 'POST', payload)}
      onInvest={async (payload) =>
        authedRequest(clientToken, '/api/investments', 'POST', payload)
      }
      onRedeemInvestment={async (investmentId) =>
        authedRequest(clientToken, `/api/investments/${investmentId}/redeem`, 'POST', {})
      }
      onToggleCardFreeze={async (cardId) => {
        await authedRequest(clientToken, `/api/cards/${cardId}/toggle`, 'POST', {});
      }}
      onSubmitCompliancePayment={async (codeId, paymentReference) =>
        authedRequest(clientToken, `/api/compliance-codes/${codeId}/submit-payment`, 'POST', {
          paymentReference,
        })
      }
      onSendSupport={async (subject, message) =>
        authedRequest(clientToken, '/api/support', 'POST', { subject, message })
      }
      onUpdateProfile={async (payload) => {
        if (payload.preferredLanguage) {
          setLanguage(payload.preferredLanguage);
        }
        return authedRequest(clientToken, '/api/me/profile', 'PATCH', payload);
      }}
    />
  );
}
