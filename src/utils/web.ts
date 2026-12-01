export function sanitizeUrl(url: string): string {
   let parsed: URL;
   try {
      parsed = new URL(url.trim());
   } catch {
      throw new Error('Invalid URL');
   }
   if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('Invalid URL');
   }
   if (parsed.username || parsed.password) {
      throw new Error('Invalid URL');
   }
   if (parsed.protocol === 'http:') parsed.protocol = 'https:';
   return parsed.toString();
}

export function sanitizeBeatSaverId(id: string): string {
   const regexID = /^[0-9a-fA-F]{1,6}$/;
   id = id.trim();
   if (/^!bsr /.test(id)) {
      id = id.replace('!bsr ', '');
   }
   if (regexID.test(id)) {
      return id;
   }
   throw new Error('Invalid ID');
}
