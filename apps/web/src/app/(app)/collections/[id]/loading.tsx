export default function Loading() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <div className="skeleton h-4 w-48" />
      <div className="skeleton h-64 !rounded-xl md:h-80" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="skeleton aspect-[3/4] !rounded-card" />
        ))}
      </div>
    </div>
  );
}
