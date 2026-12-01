namespace Restaurant.Application.Features.Payments;

// Ödəniş provayderi. İndi saxtadır (pul tutulmur); Stripe gələndə yalnız bu interfeysin icrası dəyişəcək.
public interface IPaymentProvider
{
    string Name { get; }

    // Uğurlu ödənişin istinad nömrəsini qaytarır; ödəniş alınmasa InvalidOperationException atılır.
    Task<string> ChargeAsync(decimal amount, string description, CancellationToken cancellationToken = default);

    Task RefundAsync(string reference, decimal amount, CancellationToken cancellationToken = default);
}
