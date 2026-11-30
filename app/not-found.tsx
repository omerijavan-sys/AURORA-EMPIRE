import Link from "next/link";

export default function NotFound() {
  return (
    <div className="panel space-y-3 text-center">
      <h1 className="title">Nothing here</h1>
      <p className="text-mist">That page doesn't exist.</p>
      <Link href="/" prefetch={false} className="btn-pink w-full">
        Go home
      </Link>
    </div>
  );
}
