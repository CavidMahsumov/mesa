namespace Restaurant.Application.Features.Auth;

public sealed record LoginResponse(
    string AccessToken,
    DateTimeOffset ExpiresAt,
    Guid UserId,
    string FullName,
    string Email,
    string[] Roles,
    string RefreshToken,
    DateTimeOffset RefreshTokenExpiresAt);