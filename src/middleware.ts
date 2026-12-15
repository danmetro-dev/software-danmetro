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
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT_PATHS.has(pathname)) return true;
  if (pathname === '/rastreio') return true;
  return PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isSameOriginMutation(req: NextRequest): boolean {
  const fetchSite = (req.headers.get('sec-fetch-site') || '').toLowerCase();
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'same-site' && fetchSite !== 'none') {
    return false;
  }

  const origin = req.headers.get('origin');
  if (origin) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const expectedHost = (
        req.headers.get('x-forwarded-host') ||
        req.headers.get('host') ||
        ''
      )
        .split(',')[0]
        .trim()
        .toLowerCase();
      if (expectedHost && originHost !== expectedHost) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function applyApiHeaders(res: NextResponse, pathname: string): NextResponse {
  res.headers.set('X-Content-Type-Options', 'nosniff');
  res.headers.set('X-Frame-Options', 'DENY');
  if (pathname.startsWith('/api/') && !pathname.startsWith('/api/attachments/')) {
    res.headers.set('Cache-Control', 'no-store, private');
  }
  return res;
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;

  // Proteção CSRF em profundidade para toda mutação de estado em /api/*
  if (pathname.startsWith('/api/') && MUTATING_METHODS.has(req.method.toUpperCase())) {
    if (!isSameOriginMutation(req)) {
      return applyApiHeaders(
        NextResponse.json(
          { error: 'Bloqueio CSRF: requisição de origem cruzada não autorizada.' },
          { status: 403 }
        ),
        pathname
      );
    }
  }

  if (isPublicPath(pathname)) {
    return applyApiHeaders(NextResponse.next(), pathname);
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
      return applyApiHeaders(res, pathname);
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

  return applyApiHeaders(NextResponse.next(), pathname);
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map)$).*)',
  ],
};
