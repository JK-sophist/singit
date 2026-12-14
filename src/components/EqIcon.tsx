export function EqIcon({ size = 14 }: { size?: number }) {
  return (
    <span aria-hidden className="inline-flex items-end gap-[2px]" style={{ height: size }}>
      <span className="eq-bar block w-[3px] bg-current" style={{ height: size }} />
      <span className="eq-bar block w-[3px] bg-current" style={{ height: size }} />
      <span className="eq-bar block w-[3px] bg-current" style={{ height: size }} />
    </span>
  );
}
