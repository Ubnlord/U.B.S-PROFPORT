import { useEffect, useState } from 'react';
import type {
  AdminDashboardPayload,
  CreateAccountPayload,
  ExchangeRateData,
  LanguageCode,
  UserDashboardPayload,
} from './types/banking.ts';
import { DEFAULT_RATES, resolveViewModeFromLocation } from './utils/bankingEngine.ts';
import { getTranslator } from './utils/i18n.ts';
import { HomePage } from './components/HomePage.tsx';
import { CreateAccountView } from './components/CreateAccountView.tsx';
import { ClientLoginView } from './components/ClientLoginView.tsx';
import { UserDashboard } from './components/UserDashboard.tsx';
import { AdminLoginView } from './components/AdminLoginView.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { supabase } from './lib/supabase.ts';

type ViewMode = 'home' | 'register' | 'user' | 'admin';

interface ApiResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  status: number;
}

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>(() =>
    resolveViewModeFromLocation(window.location.pathname, window.location.search)
  );
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [darkMode, setDarkMode] = useState(true);

  const [userToken, setUserToken] = useState<string | null>(null);
  const [userDashboard, setUserDashboard] = useState<UserDashboardPayload | null>(null);
  const [authMessage, setAuthMessage] = useState('');

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminOverview, setAdminOverview] = useState<AdminDashboardPayload | null>(null);

  const [ratesData, setRatesData] = useState<ExchangeRateData>({
    base: 'USD',
    rates: DEFAULT_RATES,
    source: 'Reference Market Desk',
    updatedAt: new Date().toISOString(),
  });

  const t = getTranslator(language);

  const navigateToView = (next: ViewMode) => {
    setViewMode(next);
    const url =
      next === 'register'
        ? '/?view=register'
        : next === 'user'
          ? '/?view=user'
          : next === 'admin'
            ? '/?view=admin'
            : '/';
    window.history.pushState({}, '', url);
  };

  useEffect(() => {
    const onPopState = () => {
      setViewMode(resolveViewModeFromLocation(window.location.pathname, window.location.search));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    let active = true;
    fetch('/api/rates')
      .then((r) => r.json())
      .then((data: ExchangeRateData) => {
        if (active && data?.rates) setRatesData(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Bridge any already-signed-in Supabase customer session into the full PostgreSQL UserDashboard
  useEffect(() => {
    const client = supabase;
    if (!client || userToken) return;
    let active = true;

    client.auth
      .getSession()
      .then(async ({ data }) => {
        const accessToken = data.session?.access_token;
        if (!active || !accessToken) return;
        const resp = await fetch('/api/auth/supabase-exchange', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({}),
        });
        const json = await resp.json().catch(() => ({}));
        if (active && resp.ok && json?.token && json?.dashboard) {
          setUserToken(json.token);
          setUserDashboard(json.dashboard);
          if (json.dashboard.user?.preferredLanguage) {
            setLanguage(json.dashboard.user.preferredLanguage);
          }
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [userToken]);

  async function apiRequest<T>(
    url: string,
    options: { method?: string; body?: unknown; token: string; role: 'user' | 'admin' }
  ): Promise<ApiResult<T>> {
    try {
      const resp = await fetch(url, {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${options.token}`,
        },
        ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      });
      const json = await resp.json().catch(() => ({}));
      if (resp.status === 401 || resp.status === 403) {
        if (resp.status === 401) {
          if (options.role === 'user') {
            setUserToken(null);
            setUserDashboard(null);
          } else {
            setAdminToken(null);
            setAdminOverview(null);
          }
        }
        return {
          ok: false,
          status: resp.status,
          error: json?.error || 'Authentication session expired. Please sign in again.',
        };
      }
      if (!resp.ok) {
        return {
          ok: false,
          status: resp.status,
          error: json?.error || 'Request could not be completed.',
        };
      }
      return { ok: true, status: resp.status, data: json as T };
    } catch {
      return {
        ok: false,
        status: 0,
        error: 'Network error while communicating with banking services.',
      };
    }
  }

  const handleUserLanguageChange = (nextLang: LanguageCode) => {
    setLanguage(nextLang);
    if (userToken) {
      apiRequest<{ dashboard: UserDashboardPayload }>('/api/me/preferences', {
        method: 'PATCH',
        token: userToken,
        role: 'user',
        body: { preferredLanguage: nextLang },
      }).then((res) => {
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
        }
      });
    }
  };

  if (viewMode === 'home') {
    return (
      <HomePage
        t={t}
        language={language}
        onChangeLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        ratesData={ratesData}
        onOpenClientPortal={() => {
          setAuthMessage('');
          navigateToView('user');
        }}
        onOpenCreateAccount={() => navigateToView('register')}
        onOpenAdminConsole={() => navigateToView('admin')}
      />
    );
  }

  if (viewMode === 'register') {
    return (
      <CreateAccountView
        t={t}
        language={language}
        onChangeLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onBackHome={() => navigateToView('home')}
        onOpenClientLogin={() => navigateToView('user')}
        onSubmitCreateAccount={async (payload: CreateAccountPayload) => {
          try {
            const resp = await fetch('/api/accounts/register', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload),
            });
            const json = await resp.json().catch(() => ({}));
            if (!resp.ok || !json?.token || !json?.dashboard) {
              return {
                ok: false,
                error: json?.error || 'Could not create account. Please verify your information.',
              };
            }
            setUserToken(json.token);
            setUserDashboard(json.dashboard);
            if (json.dashboard.user?.preferredLanguage) {
              setLanguage(json.dashboard.user.preferredLanguage);
            }
            setAuthMessage('');
            navigateToView('user');
            return { ok: true };
          } catch {
            return {
              ok: false,
              error: 'Network error while provisioning your account.',
            };
          }
        }}
      />
    );
  }

  if (viewMode === 'admin') {
    if (!adminToken || !adminOverview) {
      return (
        <AdminLoginView
          t={t}
          language={language}
          onChangeLanguage={setLanguage}
          darkMode={darkMode}
          onToggleDarkMode={() => setDarkMode((v) => !v)}
          onBackHome={() => navigateToView('home')}
          onAuthenticated={({ token, overview }) => {
            setAdminToken(token);
            setAdminOverview(overview);
          }}
        />
      );
    }

    return (
      <AdminDashboard
        t={t}
        data={adminOverview}
        language={language}
        onChangeLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onLogout={() => {
          setAdminToken(null);
          setAdminOverview(null);
          navigateToView('home');
        }}
        onSwitchToUserDashboard={() => navigateToView('user')}
        onCreateUser={async (payload) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>('/api/admin/users', {
            method: 'POST',
            token: adminToken,
            role: 'admin',
            body: payload,
          });
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
            return { ok: true };
          }
          return { ok: false, error: res.error };
        }}
        onUpdateStatus={async (userId, status) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            `/api/admin/users/${userId}/status`,
            {
              method: 'PATCH',
              token: adminToken,
              role: 'admin',
              body: { status },
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
          }
        }}
        onAdjustBalance={async (payload) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            `/api/admin/users/${payload.userId}/balance`,
            {
              method: 'POST',
              token: adminToken,
              role: 'admin',
              body: {
                action: payload.action,
                currency: payload.currency,
                amount: payload.amount,
                note: payload.note,
              },
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
            return { ok: true };
          }
          return { ok: false, error: res.error };
        }}
        onUpdateComplianceFlags={async (userId, flags) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            `/api/admin/users/${userId}/compliance-flags`,
            {
              method: 'PATCH',
              token: adminToken,
              role: 'admin',
              body: flags,
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
          }
        }}
        onChargeCompliance={async (payload) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            '/api/admin/compliance-charges',
            {
              method: 'POST',
              token: adminToken,
              role: 'admin',
              body: payload,
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
            return { ok: true };
          }
          return { ok: false, error: res.error };
        }}
        onConfirmCompliancePayment={async (codeId, decision) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            `/api/admin/compliance-codes/${codeId}/payment`,
            {
              method: 'PATCH',
              token: adminToken,
              role: 'admin',
              body: { decision },
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
            return { ok: true };
          }
          return { ok: false, error: res.error };
        }}
        onProcessLoan={async (loanId, decision) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            `/api/admin/loans/${loanId}`,
            {
              method: 'PATCH',
              token: adminToken,
              role: 'admin',
              body: { decision },
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
          }
        }}
        onProcessTransaction={async (txId, decision) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            `/api/admin/transactions/${txId}`,
            {
              method: 'PATCH',
              token: adminToken,
              role: 'admin',
              body: { decision },
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
            return { ok: true };
          }
          return { ok: false, error: res.error };
        }}
        onReplySupport={async (ticketId, reply) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            `/api/admin/support/${ticketId}/reply`,
            {
              method: 'POST',
              token: adminToken,
              role: 'admin',
              body: { reply },
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
          }
        }}
        onSendAdminMessage={async (payload) => {
          const res = await apiRequest<{ overview: AdminDashboardPayload }>(
            '/api/admin/messages',
            {
              method: 'POST',
              token: adminToken,
              role: 'admin',
              body: payload,
            }
          );
          if (res.ok && res.data?.overview) {
            setAdminOverview(res.data.overview);
            return { ok: true };
          }
          return { ok: false, error: res.error };
        }}
        onSyncToSupabase={async (confirm = false, backupReference?: string) => {
          const res = await apiRequest<{
            result?: { message?: string };
            overview?: AdminDashboardPayload;
          }>('/api/admin/supabase-sync', {
            method: 'POST',
            token: adminToken,
            role: 'admin',
            body: { confirm, backupVerified: Boolean(backupReference), backupReference },
          });
          if (res.ok) {
            if (res.data?.overview) {
              setAdminOverview(res.data.overview);
            }
            return { ok: true, message: res.data?.result?.message };
          }
          return { ok: false, error: res.error };
        }}
      />
    );
  }

  // Client Portal ('user')
  if (!userToken || !userDashboard) {
    return (
      <ClientLoginView
        t={t}
        language={language}
        message={authMessage}
        onChangeLanguage={setLanguage}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((v) => !v)}
        onBackHome={() => navigateToView('home')}
        onOpenCreateAccount={() => navigateToView('register')}
        onLoginSubmit={async ({ email, password }) => {
          const cleanEmail = email.trim().toLowerCase();
          try {
            const resp = await fetch('/api/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: cleanEmail, password }),
            });
            const json = await resp.json().catch(() => ({}));
            if (resp.ok && json?.token && json?.dashboard) {
              setUserToken(json.token);
              setUserDashboard(json.dashboard);
              if (json.dashboard.user?.preferredLanguage) {
                setLanguage(json.dashboard.user.preferredLanguage);
              }
              setAuthMessage('');
              return { ok: true };
            }

            // Fallback: verify against Supabase Auth if user registered via Supabase
            const client = supabase;
            if (client && resp.status === 401) {
              const supaRes = await client.auth.signInWithPassword({
                email: cleanEmail,
                password,
              });
              const accessToken = supaRes.data.session?.access_token;
              if (!supaRes.error && accessToken) {
                const exchangeResp = await fetch('/api/auth/supabase-exchange', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${accessToken}`,
                  },
                  body: JSON.stringify({}),
                });
                const exchangeJson = await exchangeResp.json().catch(() => ({}));
                if (exchangeResp.ok && exchangeJson?.token && exchangeJson?.dashboard) {
                  setUserToken(exchangeJson.token);
                  setUserDashboard(exchangeJson.dashboard);
                  if (exchangeJson.dashboard.user?.preferredLanguage) {
                    setLanguage(exchangeJson.dashboard.user.preferredLanguage);
                  }
                  setAuthMessage('');
                  return { ok: true };
                }
                return {
                  ok: false,
                  error:
                    exchangeJson?.error ||
                    'Could not link your authenticated session to a banking profile.',
                };
              }
              if (supaRes.error?.message?.toLowerCase().includes('email not confirmed')) {
                return { ok: false, error: supaRes.error.message };
              }
            }

            return {
              ok: false,
              error: json?.error || 'Invalid email address or password.',
            };
          } catch {
            return { ok: false, error: 'Network error while signing in.' };
          }
        }}
      />
    );
  }

  return (
    <UserDashboard
      t={t}
      data={userDashboard}
      ratesData={ratesData}
      language={language}
      onChangeLanguage={handleUserLanguageChange}
      darkMode={darkMode}
      onToggleDarkMode={() => setDarkMode((v) => !v)}
      onLogout={async () => {
        await supabase?.auth.signOut().catch(() => {});
        setUserToken(null);
        setUserDashboard(null);
        navigateToView('home');
      }}
      onSwitchCurrency={async (targetCurrency) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>(
          '/api/me/switch-currency',
          {
            method: 'POST',
            token: userToken,
            role: 'user',
            body: { targetCurrency },
          }
        );
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onVerifyClearanceCode={async (codeType, codeValue) => {
        const res = await apiRequest<{ ok: boolean }>('/api/transfers/verify-clearance', {
          method: 'POST',
          token: userToken,
          role: 'user',
          body: { codeType, codeValue },
        });
        return res.ok ? { ok: true } : { ok: false, error: res.error };
      }}
      onWireTransfer={async (payload) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>('/api/transfers/wire', {
          method: 'POST',
          token: userToken,
          role: 'user',
          body: payload,
        });
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onInternalTransfer={async (payload) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>(
          '/api/transfers/internal',
          {
            method: 'POST',
            token: userToken,
            role: 'user',
            body: payload,
          }
        );
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onRequestDepositOrWithdraw={async (payload) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>(
          '/api/transactions/request',
          {
            method: 'POST',
            token: userToken,
            role: 'user',
            body: payload,
          }
        );
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onPayBill={async (payload) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>('/api/bills', {
          method: 'POST',
          token: userToken,
          role: 'user',
          body: payload,
        });
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onApplyLoan={async (payload) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>('/api/loans', {
          method: 'POST',
          token: userToken,
          role: 'user',
          body: payload,
        });
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onInvest={async (payload) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>('/api/investments', {
          method: 'POST',
          token: userToken,
          role: 'user',
          body: payload,
        });
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onRedeemInvestment={async (investmentId) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>(
          `/api/investments/${investmentId}/redeem`,
          {
            method: 'POST',
            token: userToken,
            role: 'user',
          }
        );
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onToggleCardFreeze={async (cardId) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>(
          `/api/cards/${cardId}/toggle`,
          {
            method: 'POST',
            token: userToken,
            role: 'user',
          }
        );
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
        }
      }}
      onSubmitCompliancePayment={async (codeId, paymentReference) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>(
          `/api/compliance-codes/${codeId}/submit-payment`,
          {
            method: 'POST',
            token: userToken,
            role: 'user',
            body: { paymentReference },
          }
        );
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onSendSupport={async (subject, message) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>('/api/support', {
          method: 'POST',
          token: userToken,
          role: 'user',
          body: { subject, message },
        });
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
      onUpdateProfile={async (payload) => {
        const res = await apiRequest<{ dashboard: UserDashboardPayload }>('/api/me/profile', {
          method: 'PATCH',
          token: userToken,
          role: 'user',
          body: payload,
        });
        if (res.ok && res.data?.dashboard) {
          setUserDashboard(res.data.dashboard);
          if (res.data.dashboard.user?.preferredLanguage) {
            setLanguage(res.data.dashboard.user.preferredLanguage);
          }
          return { ok: true };
        }
        return { ok: false, error: res.error };
      }}
    />
  );
}
