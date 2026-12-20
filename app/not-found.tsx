import Link from "next/link";
import { Compass } from "lucide-react";
import { EmptyState } from "@/components/empty-state";

export default function NotFound() {
  return (
    <EmptyState
      icon={Compass}
      eyebrow="404 Not Found"
      title="This route is not part of the shell"
      description="The page you requested does not exist yet in the Mess Mode foundation prototype."
      action={
        <Link
          href="/"
          className="inline-flex items-center rounded-lg bg-charcoal-900 px-4 py-2 text-sm font-medium text-cream-50 transition-colors hover:bg-charcoal-800"
        >
          Return to overview
        </Link>
      }
    />
  );
}
