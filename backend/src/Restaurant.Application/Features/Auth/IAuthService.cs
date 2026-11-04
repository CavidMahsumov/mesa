using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Auth
{
    public interface IAuthService
    {
        Task<LoginResponse?> LoginAsync(LoginRequest request);
        Task<LoginResponse?> RefreshAsync(string refreshToken);
        Task LogoutAsync(string refreshToken);
        Task RevokeAllForUserAsync(Guid UserId);
    }
}
