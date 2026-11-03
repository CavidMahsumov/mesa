namespace Restaurant.Application.Features.Auth;

public sealed record LoginRequest(
    string RestaurantCode,
    string Email,
    string Password);