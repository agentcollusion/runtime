const pageSize = 128;
const firstSqliteInteger = -(2n ** 63n);

export function* auditRows(database) {
  // Early Node 22 versions can collect the statement behind an active iterator.
  // Read bounded pages using the event table's integer primary key.
  const pageQuery = database.prepare(
    'SELECT sequence, body, hash FROM events WHERE sequence >= ? ORDER BY sequence LIMIT ?',
  );
  let nextSequence = firstSqliteInteger;
  for (;;) {
    const page = pageQuery.all(nextSequence, pageSize);
    yield* page;
    if (page.length < pageSize) return;
    nextSequence = BigInt(page.at(-1).sequence) + 1n;
  }
}
