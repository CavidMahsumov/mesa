using Restaurant.Application.Features.Auth;

namespace Restaurant.Application.Features.Restaurants;

public sealed record RegisterRestaurantRequest(
    string RestaurantName,
    // İşçilərin girişdə yazdığı kod; boşdursa, addan yaradılır.
    string? RestaurantCode,
    string FullName,
    string Email,
    string Password);

public sealed record RegisterRestaurantResponse(string RestaurantCode, LoginResponse Session);

public sealed record RestaurantProfileDto(string Name, string Code, string? ContactName, string? ContactEmail, DateTimeOffset CreatedAt);

public interface IRestaurantAccountService
{
    // Yeni restoran və onun ilk admini birlikdə yaranır. Səhv məlumat — ArgumentException, kod tutulub — InvalidOperationException.
    Task<RegisterRestaurantResponse> RegisterAsync(RegisterRestaurantRequest request, CancellationToken cancellationToken = default);

    Task<RestaurantProfileDto?> GetAsync(Guid tenantId, CancellationToken cancellationToken = default);

    Task<RestaurantProfileDto?> RenameAsync(Guid tenantId, string? name, CancellationToken cancellationToken = default);

    // Restoranı bağlayır: heç kim daxil ola bilmir, müştərilər görmür; məlumat bazada qalır.
    Task CloseAsync(Guid tenantId, Guid adminId, string? password, CancellationToken cancellationToken = default);
}
