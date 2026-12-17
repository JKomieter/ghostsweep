import { NextResponse, type NextRequest } from 'next/server';
import crypto from 'crypto';
import {
  MICROSOFT_READ_SCOPE,
  MICROSOFT_SEND_COOKIE,
  MICROSOFT_SEND_SCOPE,
  microsoftRedirectUri,
  safeReturnTo,
} from '@/utils/microsoft-oauth';

const MICROSOFT_AUTH_URL = 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function GET(request: NextRequest) {
  // Same host the user is on (www or apex), from a fixed list of registered redirect URIs
  const redirectUri = microsoftRedirectUri(request.nextUrl.origin);

  // Generate a cryptographically random state value to prevent CSRF attacks
  const state = crypto.randomBytes(32).toString('hex');

  // ?purpose=send: the user is sending a deletion request from Outlook and agreed to let GhostSweep send
  // from this address. Only then is Mail.Send requested.
  const sending = request.nextUrl.searchParams.get('purpose') === 'send';
  const hint = request.nextUrl.searchParams.get('login_hint')?.trim() ?? '';

  const params = new URLSearchParams({
    client_id: process.env.MICROSOFT_CLIENT_ID!,
    redirect_uri: redirectUri,
    response_type: 'code',
    // Mail.Read (read-only, includes message bodies) is needed to analyse emails during a sweep.
    // The normal connect requests no send, write or delete permissions. Mail.Send is added only in the
    // send flow above, to send deletion requests the user approved.
    scope: sending ? MICROSOFT_SEND_SCOPE : MICROSOFT_READ_SCOPE,
    response_mode: 'query',
    state,
  });
  if (sending && EMAIL_RE.test(hint)) params.set('login_hint', hint);

  const res = NextResponse.redirect(`${MICROSOFT_AUTH_URL}?${params.toString()}`);

  // Store state in a secure httpOnly cookie for verification in the callback
  res.cookies.set('microsoft_oauth_state', state, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    maxAge: 10 * 60, // 10 minutes
    path: '/',
  });
  // Always set, so a send flow abandoned earlier can't leak into a later normal connect
  res.cookies.set(
    MICROSOFT_SEND_COOKIE,
    sending ? JSON.stringify({ address: hint.toLowerCase(), returnTo: safeReturnTo(request.nextUrl.searchParams.get('return_to')) }) : '',
    { httpOnly: true, secure: true, sameSite: 'lax', maxAge: sending ? 10 * 60 : 0, path: '/' },
  );

  return res;
}
