namespace Restaurant.Domain.Enums;

public enum PointTransactionType
{
    // Hesab bağlananda qazanılan bal.
    Earned = 1,
    // Hədiyyə yeməyə xərclənən bal.
    Redeemed = 2,
    // Hədiyyə yemək ləğv olunanda geri qaytarılan bal.
    Refunded = 3,
    // Yemək gözləyərkən oyunda qazanılan bal.
    Game = 4,
}
