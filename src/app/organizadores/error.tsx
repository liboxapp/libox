'use client';

import { PageFailure, type PageError } from '@/components/page-failure';

/** Inside the layout: who acts can still be seen, and changed. */
export default function OrganizersError({ retry }: PageError) {
  return <PageFailure retry={retry} />;
}
