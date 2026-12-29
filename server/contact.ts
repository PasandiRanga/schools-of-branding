/** What counts as an email address and a phone number. Used by the server and by the import screen, so both agree. */
export const isEmail = (s: string) => s.length <= 200 && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(s);
export const isPhone = (s: string) => s.length <= 25 && /^[+0-9 ()./-]+$/.test(s) && s.replace(/\D/g, "").length >= 9;
