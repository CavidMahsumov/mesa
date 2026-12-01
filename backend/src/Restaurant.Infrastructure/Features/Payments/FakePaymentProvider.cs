using Restaurant.Application.Features.Payments;

namespace Restaurant.Infrastructure.Features.Payments;

// Saxta ödəniş: kart soruşulmur, pul tutulmur, həmişə uğurludur.
public sealed class FakePaymentProvider : IPaymentProvider
{
    public string Name => "fake";

    public Task<string> ChargeAsync(decimal amount, string description, CancellationToken cancellationToken = default) =>
        Task.FromResult($"fake_{Guid.NewGuid():N}");

    public Task RefundAsync(string reference, decimal amount, CancellationToken cancellationToken = default) =>
        Task.CompletedTask;
}
