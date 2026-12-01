namespace Restaurant.Domain.Enums;

public enum ReservationStatus
{
    Confirmed = 1,
    // Müştəri gəlib, masadadır.
    Seated = 2,
    // Hesab bağlanıb (və ya vaxt bitib) — masa boşdur.
    Completed = 3,
    Cancelled = 4,
    // Müştəri gəlməyib.
    NoShow = 5,
}

public enum ReservationPaymentStatus
{
    Paid = 1,
    // Vaxtında ləğv — pul qaytarılıb.
    Refunded = 2,
    // Gec ləğv və ya gəlməyib — restoranda qalıb.
    Kept = 3,
    // Son hesabdan çıxılıb.
    Applied = 4,
}
