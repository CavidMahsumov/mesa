using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Restaurant.Application.Features.Auth;
using Restaurant.Application.Features.Customers;

namespace Restaurant.Api.Controllers;

[ApiController]
[Route("api/customer-auth")]
public sealed class CustomerAuthController(ICustomerAuthService customerAuth) : ControllerBase
{
    [HttpPost("register")]
    [EnableRateLimiting("register")]
    public async Task<IActionResult> Register(CustomerRegisterRequest request, CancellationToken cancellationToken) =>
        ToResult(await customerAuth.RegisterAsync(request, cancellationToken));

    [HttpPost("login")]
    [EnableRateLimiting("login")]
    public async Task<IActionResult> Login(CustomerLoginRequest request, CancellationToken cancellationToken) =>
        ToResult(await customerAuth.LoginAsync(request, cancellationToken));

    [HttpPost("guest")]
    [EnableRateLimiting("register")]
    public async Task<IActionResult> Guest(CustomerGuestRequest request, CancellationToken cancellationToken) =>
        ToResult(await customerAuth.GuestAsync(request, cancellationToken));

    [HttpPost("refresh")]
    public async Task<IActionResult> Refresh(RefreshTokenRequest request, CancellationToken cancellationToken)
    {
        var response = await customerAuth.RefreshAsync(request.RefreshToken, cancellationToken);
        return response is null
            ? Unauthorized(new { message = "Sessiya bitib, yenidən daxil ol." })
            : Ok(response);
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout(RefreshTokenRequest request, CancellationToken cancellationToken)
    {
        await customerAuth.LogoutAsync(request.RefreshToken, cancellationToken);
        return NoContent();
    }

    private IActionResult ToResult(CustomerAuthResult result) => result.Error switch
    {
        CustomerAuthError.None => Ok(result.Response),
        CustomerAuthError.InvalidInput => BadRequest(new { message = result.Message }),
        CustomerAuthError.PhoneAlreadyRegistered => Conflict(new { message = result.Message }),
        CustomerAuthError.LockedOut => StatusCode(StatusCodes.Status429TooManyRequests, new { message = result.Message }),
        _ => Unauthorized(new { message = result.Message }),
    };
}