// the arguments of the message tools, as the tests send them.
export const EXACT = 'line one\nline "two"\tand \'three\' cost $HOME `x`\r\nend\n';
export const OTHER = '22222222-2222-4222-8222-222222222222';
// characters that reorder or hide text, the ends of each refused range among them.
export const HIDDEN = [0x61c, 0x200b, 0x200e, 0x200f, 0x2028, 0x2029, 0x202a, 0x202e, 0x2060, 0x2064, 0x2066, 0x206f, 0xfeff, 0xe0000, 0xe007f]
  .map(code => String.fromCodePoint(code));

export const note = (to, text = EXACT) => ({ message: { type: 'note', to, text } });
export const report = (outcome = 'done', text = 'Traced it.') => ({ message: { type: 'report', outcome, text } });
export const resend = id => ({ message: { type: 'resend', message_id: id } });
export const read = id => ({ message_id: id });
