// Two made-up people. The demo signs in as one of them at a time.
export type Person = { id: string; email: string; name: string };
export const people: Record<'sam' | 'riley', Person> = {
  sam: { id: 'demo-sam', email: 'sam@example.com', name: 'Sam' },
  riley: { id: 'demo-riley', email: 'riley@example.com', name: 'Riley' },
};
export type PersonKey = keyof typeof people;
