import { NotFoundState } from '@/components/ui/NotFoundState';

/** 404 raised by a page inside the app (an event or place that does not exist): keeps the navigation around it. */
export default function AppNotFound() {
  return <NotFoundState />;
}
