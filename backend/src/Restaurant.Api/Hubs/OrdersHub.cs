using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;

namespace Restaurant.Api.Hubs;

[Authorize]
public sealed class OrdersHub : Hub
{
    public static string KitchenGroup(Guid tenantId) => $"tenant:{tenantId:N}:kitchen";

    public static string WaiterGroup(Guid tenantId, Guid waiterId) => $"tenant:{tenantId:N}:waiter:{waiterId:N}";

    public override async Task OnConnectedAsync()
    {
        var user = Context.User!;
        if (!Guid.TryParse(user.FindFirstValue("tenant_id"), out var tenantId))
        {
            Context.Abort();
            return;
        }

        if (user.IsInRole("Admin") || user.IsInRole("Kitchen"))
            await Groups.AddToGroupAsync(Context.ConnectionId, KitchenGroup(tenantId));

        if (user.IsInRole("Waiter")
            && Guid.TryParse(user.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? user.FindFirstValue(JwtRegisteredClaimNames.Sub), out var waiterId))
            await Groups.AddToGroupAsync(Context.ConnectionId, WaiterGroup(tenantId, waiterId));

        await base.OnConnectedAsync();
    }
}
