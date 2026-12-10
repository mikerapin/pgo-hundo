import type { Problem } from '../../pipeline/problems';

// override:<action>:<boss id>, with ":2", ":3" for repeats. Boss ids hold colons, so match the id as a prefix.
export function problemNames(p: Problem, action: string, id: string): boolean {
  const head = `override:${action}:${id}`;
  return p.id === head || (p.id.startsWith(`${head}:`) && /^\d+$/.test(p.id.slice(head.length + 1)));
}
