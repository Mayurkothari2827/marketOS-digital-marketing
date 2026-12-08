import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from '../services/supabase/client';
import type { SubscriptionRecord, UserProfile } from '../types/platform';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  activeSubscription: SubscriptionRecord | null;
  loading: boolean;
  supabaseReady: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeSubscription, setActiveSubscription] = useState<SubscriptionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [supabaseReady, setSupabaseReady] = useState(isSupabaseConfigured());

  const loadAccountDetails = useCallback(async (uid: string) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const [{ data: prof }, { data: sub }] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', uid).maybeSingle(),
      supabase
        .from('subscriptions')
        .select('*, subscription_plans(*)')
        .eq('user_id', uid)
        .in('status', ['active', 'past_due', 'cancelled'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    if (prof) setProfile(prof as UserProfile);
    if (sub) {
      // Automatically mark expired client-side view if current_end has elapsed
      const row = sub as SubscriptionRecord;
      if (row.status === 'active' && row.current_end && new Date(row.current_end) < new Date()) {
        row.status = 'expired';
      }
      setActiveSubscription(row);
    } else {
      setActiveSubscription(null);
    }
  }, []);

  const refreshAccount = useCallback(async () => {
    const ready = isSupabaseConfigured();
    setSupabaseReady(ready);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    setUser(data.session?.user ?? null);
    if (data.session?.user) {
      await loadAccountDetails(data.session.user.id);
    } else {
      setProfile(null);
      setActiveSubscription(null);
    }
    setLoading(false);
  }, [loadAccountDetails]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    setSupabaseReady(isSupabaseConfigured());
    if (!supabase) {
      setLoading(false);
      return;
    }

    refreshAccount();

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        await loadAccountDetails(nextSession.user.id);
      } else {
        setProfile(null);
        setActiveSubscription(null);
      }
      setLoading(false);
    });

    return () => {
      listener.subscription.unsubscribe();
    };
  }, [loadAccountDetails, refreshAccount]);

  const signInWithGoogle = async () => {
    setAuthError(null);
    const supabase = getSupabaseClient();
    if (!supabase) {
      setAuthError(
        'Supabase is not configured yet. Add your Supabase URL & Anon Key in Settings or .env to enable Google Login.'
      );
      return;
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        },
      },
    });

    if (error) {
      setAuthError(error.message);
    }
  };

  const signOut = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setSession(null);
    setProfile(null);
    setActiveSubscription(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        activeSubscription,
        loading,
        supabaseReady,
        authError,
        signInWithGoogle,
        signOut,
        refreshAccount,
        clearAuthError: () => setAuthError(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
