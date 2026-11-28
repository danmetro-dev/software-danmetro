import { NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME, verifySessionToken } from '@/lib/auth-crypto';
import { canAccessPath } from '@/lib/rbac';

const PUBLIC_EXACT_PATHS = new Set([
  '/login',
  '/acesso-negado',
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/me',
]);

const PUBLIC_PREFIXES = ['/rastreio/', '/api/equipment/qr/'];

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) return true;
  if (pathname === '/rastreio') return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  if (isPublicPath(pathname)) {
    return NextResponse.next();
  }

  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  const payload = await verifySessionToken(token);

  if (!payload) {
    if (pathname.startsWith('/api/')) {
      const res = NextResponse.json(
        { error: 'Sessão expirada ou não autenticada.' },
        { status: 401 }
      );
      if (token) {
        res.cookies.set(SESSION_COOKIE_NAME, '', {
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
          path: '/',
          maxAge: 0,
        });
      }
      return res;
    }

    const loginUrl = new URL('/login', req.url);
    const fullTarget = `${pathname}${search || ''}`;
    if (fullTarget && fullTarget !== '/') {
      loginUrl.searchParams.set('next', fullTarget);
    }
    const res = NextResponse.redirect(loginUrl);
    if (token) {
      res.cookies.set(SESSION_COOKIE_NAME, '', {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 0,
      });
    }
    return res;
  }

  if (!pathname.startsWith('/api/') && !canAccessPath(payload.role, pathname)) {
    const deniedUrl = new URL('/acesso-negado', req.url);
    deniedUrl.searchParams.set('from', pathname);
    return NextResponse.redirect(deniedUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)',
  ],
};
