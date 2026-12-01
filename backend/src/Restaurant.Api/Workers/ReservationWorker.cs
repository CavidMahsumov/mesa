using Microsoft.AspNetCore.SignalR;
using Restaurant.Api.Hubs;
using Restaurant.Application.Features.Reservations;

namespace Restaurant.Api.Workers;

// Arxa planda: rezerv yeməklərini vaxtı çatanda mətbəxə göndərir və vaxtı keçmiş rezervləri bağlayır.
public sealed class ReservationWorker(
    IServiceScopeFactory scopeFactory,
    IHubContext<OrdersHub> ordersHub,
    ILogger<ReservationWorker> logger) : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(30);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(Interval);
        try
        {
            do
            {
                try
                {
                    await RunOnceAsync(stoppingToken);
                }
                catch (Exception exception) when (exception is not OperationCanceledException)
                {
                    // Baza müvəqqəti əlçatmaz ola bilər — işçi dayanmır, növbəti dəfə yenidən cəhd edir.
                    logger.LogError(exception, "Reservation worker iteration failed.");
                }
            }
            while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException)
        {
            // Server dayanır.
        }
    }

    private async Task RunOnceAsync(CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var reservations = scope.ServiceProvider.GetRequiredService<IReservationService>();

        foreach (var sent in await reservations.SendDueToKitchenAsync(cancellationToken))
        {
            var payload = new { sent.TableNumber, sent.CustomerName, sent.StartsAt, sent.ItemCount };
            var kitchen = ordersHub.Clients.Group(OrdersHub.KitchenGroup(sent.TenantId));
            await kitchen.SendAsync("OrdersChanged", CancellationToken.None);
            await kitchen.SendAsync("ReservationDue", payload, CancellationToken.None);
            await ordersHub.Clients.Group(OrdersHub.WaiterGroup(sent.TenantId, sent.WaiterId))
                .SendAsync("ReservationDue", payload, CancellationToken.None);
        }

        foreach (var tenantId in await reservations.CloseExpiredAsync(cancellationToken))
            await ordersHub.Clients.Group(OrdersHub.KitchenGroup(tenantId)).SendAsync("OrdersChanged", CancellationToken.None);
    }
}
