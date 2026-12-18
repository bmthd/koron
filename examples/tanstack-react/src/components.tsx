import type { ReactNode } from "react";

export function Note(props: { type: "info" | "warn"; label?: ReactNode; children?: ReactNode }) {
  return (
    <aside className={`note note-${props.type}`}>
      {props.label !== undefined && <strong>{props.label}</strong>}
      {props.children}
    </aside>
  );
}

export function Abbr(props: { title: string; children: ReactNode }) {
  return <abbr title={props.title}>{props.children}</abbr>;
}

export function Video(props: { id: string; start?: number; autoplay?: boolean }) {
  const params = new URLSearchParams();
  if (props.start !== undefined) params.set("start", String(props.start));
  if (props.autoplay) params.set("autoplay", "1");
  return <iframe title={props.id} src={`https://www.youtube-nocookie.com/embed/${props.id}?${params}`} />;
}

export function Badge(props: { className?: string; children?: ReactNode }) {
  return <span className={["badge", props.className].filter(Boolean).join(" ")}>{props.children}</span>;
}
