export default function Placeholder({ title, note }: { title: string; note: string }) {
  return (
    <section class="screen">
      <h1 class="title">{title}</h1>
      <div class="card muted">{note}</div>
    </section>
  );
}
