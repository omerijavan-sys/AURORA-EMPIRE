/** Town level only. The app never accepts or shows anything more precise. */
export const TOWNS = [
  "Nairobi", "Mombasa", "Kisumu", "Nakuru", "Eldoret", "Thika",
  "Athi River", "Bomet", "Bungoma", "Busia", "Chuka", "Embu",
  "Garissa", "Homa Bay", "Isiolo", "Iten", "Juja", "Kabarnet",
  "Kajiado", "Kakamega", "Kapsabet", "Kericho", "Kerugoya", "Kiambu",
  "Kikuyu", "Kilifi", "Kisii", "Kitale", "Kitengela", "Kitui",
  "Kwale", "Lamu", "Limuru", "Lodwar", "Machakos", "Malindi",
  "Mandera", "Maralal", "Marsabit", "Maseno", "Meru", "Migori",
  "Murang'a", "Naivasha", "Nanyuki", "Narok", "Ngong", "Njoro",
  "Nyahururu", "Nyeri", "Ongata Rongai", "Ruiru", "Siaya", "Voi",
  "Wajir", "Wote", "Outside Kenya",
] as const;

export function isTown(value: unknown): value is string {
  return typeof value === "string" && (TOWNS as readonly string[]).includes(value);
}
