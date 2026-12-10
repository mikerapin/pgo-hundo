export function route(pathname: string): 'edit' | 'home' {
  return pathname === '/edit' || pathname === '/edit/' ? 'edit' : 'home';
}
