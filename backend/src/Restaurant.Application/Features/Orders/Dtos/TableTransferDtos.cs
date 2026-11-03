namespace Restaurant.Application.Features.Orders.Dtos;

// Masanı ötürmək üçün seçilə bilən aktiv ofisiant.
public sealed record WaiterOptionDto(Guid Id, string FullName);

// Ötürmədən sonra hər iki ofisianta göndərilən bildiriş.
public sealed record TableTransferredNotification(
    Guid TableId,
    int TableNumber,
    Guid FromWaiterId,
    string FromWaiterName,
    Guid ToWaiterId,
    string ToWaiterName);
