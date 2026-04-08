import { gmail_v1 } from 'googleapis';

export async function listLabels(gmail: gmail_v1.Gmail): Promise<gmail_v1.Schema$Label[]> {
  const res = await gmail.users.labels.list({ userId: 'me' });
  return res.data.labels ?? [];
}

export async function findOrCreateLabel(
  gmail: gmail_v1.Gmail,
  name: string,
  cache?: Map<string, string>,
): Promise<string> {
  // Check cache first
  if (cache?.has(name)) {
    return cache.get(name)!;
  }

  const labels = await listLabels(gmail);
  const existing = labels.find(
    (l) => l.name?.toLowerCase() === name.toLowerCase(),
  );

  if (existing?.id) {
    cache?.set(name, existing.id);
    return existing.id;
  }

  const created = await gmail.users.labels.create({
    userId: 'me',
    requestBody: {
      name,
      labelListVisibility: 'labelShow',
      messageListVisibility: 'show',
    },
  });

  const id = created.data.id!;
  cache?.set(name, id);
  return id;
}

export async function applyLabel(
  gmail: gmail_v1.Gmail,
  messageId: string,
  labelId: string,
): Promise<void> {
  await gmail.users.messages.modify({
    userId: 'me',
    id: messageId,
    requestBody: { addLabelIds: [labelId] },
  });
}
