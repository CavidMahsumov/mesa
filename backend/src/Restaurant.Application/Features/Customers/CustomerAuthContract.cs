namespace Restaurant.Application.Features.Customers;

public sealed record CustomerRegisterRequest(string FirstName, string LastName, string PhoneNumber, string Password);

public sealed record CustomerLoginRequest(string PhoneNumber, string Password);

public sealed record CustomerGuestRequest(string FirstName, string LastName, string PhoneNumber);

public sealed record CustomerAuthResponse(
    string AccessToken,
    DateTimeOffset ExpiresAt,
    string RefreshToken,
    DateTimeOffset RefreshTokenExpiresAt,
    Guid CustomerId,
    string FirstName,
    string LastName,
    string PhoneNumber,
    bool IsGuest);

public enum CustomerAuthError
{
    None,
    InvalidInput,
    InvalidCredentials,
    LockedOut,
    PhoneAlreadyRegistered,
}

public sealed record CustomerAuthResult(CustomerAuthResponse? Response, CustomerAuthError Error, string? Message = null)
{
    public static CustomerAuthResult Ok(CustomerAuthResponse response) => new(response, CustomerAuthError.None);
    public static CustomerAuthResult Fail(CustomerAuthError error, string message) => new(null, error, message);
}

public interface ICustomerAuthService
{
    Task<CustomerAuthResult> RegisterAsync(CustomerRegisterRequest request, CancellationToken cancellationToken = default);
    Task<CustomerAuthResult> LoginAsync(CustomerLoginRequest request, CancellationToken cancellationToken = default);
    Task<CustomerAuthResult> GuestAsync(CustomerGuestRequest request, CancellationToken cancellationToken = default);
    Task<CustomerAuthResponse?> RefreshAsync(string refreshToken, CancellationToken cancellationToken = default);
    Task LogoutAsync(string refreshToken, CancellationToken cancellationToken = default);
}