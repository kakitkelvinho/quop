// The text is in derivation.md next to the page; the page renders it at build time.
export function Derivation({ html }: { html: string }) {
  return (
    <details className="hoDerivation">
      <summary>Solving the equation</summary>
      <div className="hoDerivation__body" dangerouslySetInnerHTML={{ __html: html }} />
    </details>
  );
}
