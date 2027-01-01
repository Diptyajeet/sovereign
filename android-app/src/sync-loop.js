// The sync conversation, kept apart from the phone so tests can run it against a real server.

/** Sends what is waiting and fetches what is new, in rounds, until both are done. Returns how many changes arrived. */
export async function syncOnce(api, call) {
  const tried = {}; let more = true; let got = 0;
  for (;;) {
    const round = await api('GET', '/sync/next', { tried });
    if (!round || (!more && !round.body.changes.length)) return got;
    const { address, cookie, sent, body } = round;
    let reply;
    try { reply = (await call(address, '/sync', body, cookie)).data; } catch (e) {
      if (e.status === 401) await api('POST', '/sync/expired', { cookie });
      throw e.status === 404 ? new Error('This website does not support sync yet.') : e;
    }
    await api('POST', '/sync/apply', { device: body.device, since: body.since, sent, reply });
    Object.assign(tried, sent); more = reply.more;
    got += reply.changes.filter((c) => !(`${c.kind}:${c.key}` in sent)).length;
  }
}

/** Reads the whole account without changing anything. */
export async function download(call, link) {
  const changes = []; let cursor = 0; let now;
  for (let more = true; more;) {
    let data;
    try { ({ data } = await call(link.address, '/sync', { device: '0'.repeat(32), since: cursor, now: Date.now(), seen: 0, changes: [] }, link.cookie)); } catch (e) {
      throw e.status === 404 ? new Error('This website does not support sync yet.') : e;
    }
    changes.push(...data.changes); ({ cursor, now, more } = data);
  }
  return { changes, cursor, now };
}
