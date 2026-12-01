// auth.js - shared login/signup logic and session handling.
// Needs supabaseClient.js to be loaded first (it defines the global `supabaseClient`).
// The role lives in the `profiles` table (the same table the server's authMiddleware reads).

export async function getUser() {
  const { data } = await supabaseClient.auth.getSession();
  return data?.session?.user || null;
}

export async function getRole(user) {
  const { data: profile } = await supabaseClient
    .from('profiles').select('role').eq('id', user.id).single();
  return profile?.role || user.user_metadata?.role || 'buyer';
}

// Where each role lands after logging in
export const landingFor = (role) => (role === 'developer' ? 'developer-dashboard.html' : 'catalog.html');

export async function signUp({ fullName, email, password, role }) {
  const { data, error } = await supabaseClient.auth.signUp({
    email, password, options: { data: { full_name: fullName, role } },
  });
  if (error) throw error;
  // When the email is already registered, Supabase answers without an error but with no identities
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new Error('An account with this email already exists. Try signing in instead.');
  }
  return data; // data.session is null while email confirmation is switched on
}

// Turns Supabase / network errors into messages a user can act on
export function friendlyError(err) {
  const msg = String(err?.message || err || '');
  if (/invalid login credentials/i.test(msg)) return 'Wrong email or password.';
  if (/email not confirmed/i.test(msg)) return 'Please confirm your email first. Check your inbox for the link.';
  if (/already registered|already exists/i.test(msg)) return 'An account with this email already exists. Try signing in instead.';
  if (/password/i.test(msg) && /6|short|weak/i.test(msg)) return 'Choose a password of at least 6 characters.';
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Wait a minute and try again.';
  if (/failed to fetch|networkerror|load failed/i.test(msg)) return 'Cannot reach the sign-in service. Check your internet connection and try again.';
  return msg || 'Something went wrong. Please try again.';
}

export async function signIn({ email, password }) {
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data;
}

export async function signOut() {
  await supabaseClient.auth.signOut();
  window.location.href = 'login.html';
}

// Call at the top of a protected page: const user = await requireAuth('developer');
// Logged-out visitors go to login. Someone with the wrong role goes to their own landing page.
export async function requireAuth(requiredRole) {
  const user = await getUser();
  if (!user) {
    window.location.href = 'login.html';
    return null;
  }
  const role = await getRole(user);
  if (requiredRole && role !== requiredRole) {
    window.location.href = landingFor(role);
    return null;
  }
  return user;
}