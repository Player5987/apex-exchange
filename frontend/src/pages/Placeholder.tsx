export default function Placeholder({ title }: { title: string }) {
  return (
    <section className="bg-surface border border-border rounded-md p-gutter-lg">
      <h1 className="text-headline-md">{title}</h1>
      <p className="text-body-sm text-on-surface-variant">This page is built in step 8.</p>
    </section>
  );
}
