// Add as a NEW file to the existing Backup Apps Script project. Keep the CSV job.
// Install a time trigger for saveTassportalenFullBackups, e.g. every hour.
const TP_BACKUP_ROOT_ID = '1dQZGRqh49KorT2GWIRRqLRrWt2JcV7pJ';
function saveTassportalenFullBackups() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const root = DriveApp.getFolderById(TP_BACKUP_ROOT_ID);
    const folders = root.getFoldersByName('Fullständiga säkerhetskopior');
    const destination = folders.hasNext() ? folders.next() : root.createFolder('Fullständiga säkerhetskopior');
    const owner = Session.getEffectiveUser().getEmail().toLowerCase();
    if (!owner) throw new Error('Kan inte kontrollera det aktiva Gmail-kontot.');
    const savedMessages = [], completed = new Set();
    // Do not filter by a thread label: another part/retry may arrive in the same thread.
    for (let start = 0; start < 500; start += 50) {
      const threads = GmailApp.search('in:anywhere newer_than:30d subject:"Tassportalen – fullständig säkerhetskopia" has:attachment from:me to:me', start, 50);
      if (!threads.length) break;
      for (const thread of threads) for (const message of thread.getMessages()) {
        const sender = message.getFrom().match(/<([^>]+)>/)?.[1] || message.getFrom();
        if (sender.toLowerCase() !== owner || !message.getSubject().startsWith('Tassportalen – fullständig säkerhetskopia ')) continue;
        const attachments = message.getAttachments({includeInlineImages:false,includeAttachments:true});
        const descriptor = attachments.find(a => /^backup-\d{13}-[a-f0-9]{12}-[a-f0-9]{16}\.parts\.json$/.test(a.getName()));
        if (!descriptor) continue;
        const id = descriptor.getName().replace(/\.parts\.json$/, '');
        const manifest = JSON.parse(descriptor.getDataAsString('UTF-8'));
        if (manifest.format !== 1 || manifest.encryption !== 'AES-256-GCM' || !Array.isArray(manifest.parts) || !manifest.parts.length || manifest.parts.length > 10000) throw new Error('Ogiltig kontrollista: ' + id);
        const child = destination.getFoldersByName(id);
        const folder = child.hasNext() ? child.next() : destination.createFolder(id);
        const sha256 = bytes => Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes).map(b => (b & 255).toString(16).padStart(2, '0')).join('');
        function store(blob) {
          const bytes = blob.getBytes(), matches = folder.getFilesByName(blob.getName());
          if (matches.hasNext()) {
            if (sha256(matches.next().getBlob().getBytes()) !== sha256(bytes)) throw new Error('Filer med samma namn skiljer sig: ' + blob.getName());
          } else folder.createFile(blob.copyBlob());
        }
        store(descriptor);
        for (const attachment of attachments) {
          const part = manifest.parts.find(p => p.name === attachment.getName());
          if (part) {
            if (!/^tassportalen-backup-\d{13}-[a-f0-9]{12}-[a-f0-9]{16}\.part\d{4,}$/.test(part.name)) throw new Error('Ogiltigt delnamn.');
            const bytes = attachment.getBytes();
            if (bytes.length !== part.bytes || sha256(bytes) !== part.sha256) throw new Error('Skadad backup-del: ' + part.name);
            store(attachment);
          } else if (attachment.getName() === 'recovery.txt') store(attachment);
        }
        // A receipt is written only after every part is present and individually verified.
        let complete = true;
        for (const part of manifest.parts) {
          const existing = folder.getFilesByName(part.name);
          if (!existing.hasNext()) { complete = false; break; }
          const bytes = existing.next().getBlob().getBytes();
          if (bytes.length !== part.bytes || sha256(bytes) !== part.sha256) throw new Error('Sparad backup-del är skadad: ' + part.name);
        }
        savedMessages.push({id, thread, message});
        if (complete) completed.add(id);
        if (complete && !folder.getFilesByName('COMPLETE.json').hasNext()) {
          folder.createFile('COMPLETE.json', JSON.stringify({backup:manifest.backup,parts:manifest.parts.length,parts_verified:true,checked_at:new Date().toISOString(),note:'Delarnas kontrollsummor är kontrollerade. Krypteringen och återställningen kontrolleras separat med återställningsnyckeln.'}, null, 2), MimeType.PLAIN_TEXT);
        }
      }
      if (threads.length < 50) break;
    }
    // Mark earlier messages too when the final part arrives in this run.
    if (completed.size) {
      const label = GmailApp.getUserLabelByName('SparadPåDrive') || GmailApp.createLabel('SparadPåDrive');
      for (const saved of savedMessages) if (completed.has(saved.id)) {
        saved.thread.addLabel(label);
        saved.message.markRead();
      }
    }
  } finally { lock.releaseLock(); }
}
