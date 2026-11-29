/** An identifier in a --text-sm line: mono, one step below (§8.3). */
export function Ident({ children }: { children: React.ReactNode }) {
  return <code className="font-mono text-xs">{children}</code>;
}
