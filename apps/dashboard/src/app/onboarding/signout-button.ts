import { getAuthClient } from '@/lib/auth-client';
import { disconnectSocket } from '@/lib/socket';

export async function authClientSignOutAndRedirect() {
  await getAuthClient().signOut();
  disconnectSocket();
  window.location.href = '/login';
}
