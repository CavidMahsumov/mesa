using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Npgsql;
using Restaurant.Application.Features.MenuItems.Queries;
using Restaurant.Application.Features.Orders.Commands;
using Restaurant.Application.Features.Payments;
using Restaurant.Application.Features.Reservations;
using Restaurant.Domain.Entities;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Persistence;

namespace Restaurant.Infrastructure.Features.Reservations;

public sealed class ReservationService : IReservationService
{
    private const int MaxActivePerCustomer = 3;
    private const int MaxLines = 30;
    private const int MaxQuantityPerLine = 20;
    // Tam ölçüdə masa yoxdursa, ən çox bu qədər böyük ölçü təklif olunur (2 nəfər → 3 və 4 nəfərlik).
    private const int MaxLargerSizes = 2;
    private static readonly TimeSpan MinNotice = TimeSpan.FromMinutes(15);
    private static readonly TimeSpan MaxAhead = TimeSpan.FromDays(60);

    private readonly RestaurantDbContext _dbContext;
    private readonly IMenuItemQueryService _menuItems;
    private readonly IPaymentProvider _payments;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ReservationService> _logger;

    public ReservationService(
        RestaurantDbContext dbContext,
        IMenuItemQueryService menuItems,
        IPaymentProvider payments,
        IServiceScopeFactory scopeFactory,
        ILogger<ReservationService> logger)
    {
        _dbContext = dbContext;
        _menuItems = menuItems;
        _payments = payments;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public async Task<IReadOnlyList<ReservableRestaurantDto>> GetRestaurantsAsync(CancellationToken cancellationToken = default) =>
        await _dbContext.Tenants.AsNoTracking()
            .Where(tenant => tenant.IsActive && tenant.ReservationsEnabled)
            .OrderBy(tenant => tenant.RestaurantName)
            .Select(tenant => new ReservableRestaurantDto(
                tenant.Id, tenant.RestaurantName, tenant.ReservationDeposit, tenant.ReservationPrepayPercent,
                tenant.ReservationFreeCancelHours, tenant.ReservationDurationMinutes))
            .ToListAsync(cancellationToken);

    public async Task<TableAvailabilityDto> GetAvailableTablesAsync(
        Guid tenantId, DateTimeOffset startsAt, int partySize, CancellationToken cancellationToken = default)
    {
        var tenant = await FindReservableTenantAsync(tenantId, cancellationToken);
        EnsureValidTime(startsAt);
        if (partySize < 1) throw new ArgumentException("Nəfər sayı ən azı 1 olmalıdır.");

        return await FindFreeTablesAsync(tenant, startsAt.ToUniversalTime(), partySize, cancellationToken);
    }

    public async Task<ReservationDto> CreateAsync(
        Guid customerId, CreateReservationRequest request, CancellationToken cancellationToken = default)
    {
        var requestedItems = request.Items ?? [];
        if (requestedItems.Count > MaxLines || requestedItems.Any(item => item.Quantity is <= 0 or > MaxQuantityPerLine))
            throw new ArgumentException($"Ən çox {MaxLines} yemək, hər birindən ən çox {MaxQuantityPerLine} porsiya seçmək olar.");
        EnsureValidTime(request.StartsAt);
        var startsAt = request.StartsAt.ToUniversalTime();

        string? paymentReference = null;
        decimal amount = 0;
        await using var transaction = await _dbContext.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        try
        {
            var customer = await _dbContext.Customers.SingleOrDefaultAsync(x => x.Id == customerId, cancellationToken)
                ?? throw new InvalidOperationException("Müştəri tapılmadı.");
            if (customer.IsGuest)
                throw new InvalidOperationException("Masa rezerv etmək üçün qeydiyyatdan keç.");

            var now = DateTimeOffset.UtcNow;
            var activeCount = await _dbContext.Reservations.CountAsync(
                x => x.CustomerId == customerId && x.Status == ReservationStatus.Confirmed && x.StartsAt > now, cancellationToken);
            if (activeCount >= MaxActivePerCustomer)
                throw new InvalidOperationException($"Eyni vaxtda ən çox {MaxActivePerCustomer} rezervin ola bilər.");

            var tenant = await FindReservableTenantAsync(request.RestaurantId, cancellationToken);
            // Masa müştərinin sözündən yox, o anda həqiqətən təklif olunan siyahıdan götürülür.
            var free = await FindFreeTablesAsync(tenant, startsAt, request.PartySize, cancellationToken);
            if (free.Tables.All(table => table.Id != request.TableId))
                throw new InvalidOperationException("Bu masa artıq tutulub. Başqa masa və ya saat seç.");

            var reservation = new Reservation(
                tenant.Id, customerId, request.TableId, request.PartySize, startsAt,
                startsAt.AddMinutes(tenant.ReservationDurationMinutes),
                startsAt.AddHours(-tenant.ReservationFreeCancelHours),
                request.Notes);

            if (requestedItems.Count > 0)
            {
                var menu = (await _menuItems.GetOrderableAsync(tenant.Id, cancellationToken)).ToDictionary(item => item.Id);
                foreach (var item in requestedItems)
                {
                    if (!menu.TryGetValue(item.MenuItemId, out var menuItem))
                        throw new InvalidOperationException("Seçdiyin yeməklərdən biri artıq menyuda yoxdur.");
                    reservation.AddItem(menuItem.Id, menuItem.Name, menuItem.Price, item.Quantity, item.Notes);
                }
            }

            amount = AmountToPay(tenant, reservation);
            if (amount != request.ExpectedAmount)
                throw new InvalidOperationException($"Ödəniləcək məbləğ dəyişib: {amount:0.00} ₼. Yenidən yoxla.");

            paymentReference = await _payments.ChargeAsync(amount, $"Rezerv {reservation.Id}", cancellationToken);
            reservation.RecordPayment(amount, _payments.Name, paymentReference);

            _dbContext.Reservations.Add(reservation);
            await _dbContext.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);

            return (await ToDtosAsync([reservation], cancellationToken)).Single();
        }
        catch (Exception exception)
        {
            await transaction.DisposeAsync();
            // Pul tutulub, amma rezerv yazılmayıbsa (məs. eyni anda başqası götürüb) — pul dərhal qaytarılır.
            if (paymentReference is not null)
                await _payments.RefundAsync(paymentReference, amount, CancellationToken.None);
            if (IsSerializationConflict(exception))
                throw new InvalidOperationException("Bu masa elə indi tutuldu. Başqa masa və ya saat seç.");
            throw;
        }
    }

    public async Task<IReadOnlyList<ReservationDto>> GetForCustomerAsync(Guid customerId, CancellationToken cancellationToken = default)
    {
        var reservations = await _dbContext.Reservations.AsNoTracking()
            .Include(x => x.Items)
            .Where(x => x.CustomerId == customerId)
            .OrderByDescending(x => x.StartsAt)
            .Take(50)
            .ToListAsync(cancellationToken);
        return await ToDtosAsync(reservations, cancellationToken);
    }

    public async Task<ReservationDto?> CancelByCustomerAsync(
        Guid customerId, Guid reservationId, CancellationToken cancellationToken = default)
    {
        var reservation = await CancelAsync(
            x => x.Id == reservationId && x.CustomerId == customerId,
            (item, now) =>
            {
                if (item.SentToKitchenAt.HasValue)
                    throw new InvalidOperationException("Yeməklərin artıq mətbəxdədir. Ləğv üçün restorana zəng et.");
                if (item.Status == ReservationStatus.Seated)
                    throw new InvalidOperationException("Sən artıq masadasan, rezerv ləğv oluna bilməz.");
                return item.CanRefundOnCancel(now);
            },
            cancellationToken);
        return reservation is null ? null : (await ToDtosAsync([reservation], cancellationToken)).Single();
    }

    public async Task<bool> CancelByRestaurantAsync(Guid tenantId, Guid reservationId, CancellationToken cancellationToken = default) =>
        await CancelAsync(x => x.Id == reservationId && x.TenantId == tenantId, (_, _) => true, cancellationToken) is not null;

    public async Task<IReadOnlyList<ReservationDto>> GetForTenantAsync(
        Guid tenantId, DateTimeOffset from, DateTimeOffset to, CancellationToken cancellationToken = default)
    {
        var fromUtc = from.ToUniversalTime();
        var toUtc = to.ToUniversalTime();
        var reservations = await _dbContext.Reservations.AsNoTracking()
            .Include(x => x.Items)
            .Where(x => x.TenantId == tenantId && x.StartsAt >= fromUtc && x.StartsAt < toUtc)
            .OrderBy(x => x.StartsAt)
            .ToListAsync(cancellationToken);
        return await ToDtosAsync(reservations, cancellationToken);
    }

    public async Task<bool> SeatAsync(Guid tenantId, Guid reservationId, CancellationToken cancellationToken = default)
    {
        var reservation = await _dbContext.Reservations
            .SingleOrDefaultAsync(x => x.Id == reservationId && x.TenantId == tenantId, cancellationToken);
        if (reservation is null) return false;

        reservation.Seat(DateTimeOffset.UtcNow);
        if (reservation.RestaurantOrderId is null)
        {
            // Ofisiant "gəldi" basmazdan əvvəl sifariş götürübsə, həmin hesab rezervə bağlanır ki, qabaqcadan ödəniş çıxılsın.
            // Çoxdan açılmış hesab əvvəlki qonaqlarındır, ona toxunulmur.
            var earliest = reservation.StartsAt.AddMinutes(-30);
            var order = await _dbContext.RestaurantOrders
                .Where(x => x.TenantId == tenantId && x.TableId == reservation.TableId && x.Status == OrderStatus.Open
                    && x.ReservationId == null && x.CreatedAt >= earliest)
                .OrderBy(x => x.CreatedAt)
                .FirstOrDefaultAsync(cancellationToken);
            if (order is not null)
            {
                order.AttachReservation(reservation.Id, reservation.PaidAmount);
                reservation.AttachOrder(order.Id);
            }
        }
        await _dbContext.SaveChangesAsync(cancellationToken);
        return true;
    }

    public Task<bool> MarkNoShowAsync(Guid tenantId, Guid reservationId, CancellationToken cancellationToken = default) =>
        ChangeAsync(tenantId, reservationId, reservation =>
        {
            if (reservation.StartsAt > DateTimeOffset.UtcNow)
                throw new InvalidOperationException("Rezervin vaxtı hələ çatmayıb.");
            reservation.MarkNoShow();
        }, cancellationToken);

    public async Task<IReadOnlyList<string>?> ChangeEndAsync(
        Guid tenantId, Guid reservationId, DateTimeOffset? endsAt, CancellationToken cancellationToken = default)
    {
        var reservation = await _dbContext.Reservations
            .SingleOrDefaultAsync(x => x.Id == reservationId && x.TenantId == tenantId, cancellationToken);
        if (reservation is null) return null;

        reservation.ChangeEnd(endsAt);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var overlaps = await Overlapping(tenantId, reservation.StartsAt, reservation.EndsAt)
            .Where(x => x.TableId == reservation.TableId && x.Id != reservation.Id)
            .OrderBy(x => x.StartsAt)
            .Select(x => x.StartsAt)
            .ToListAsync(cancellationToken);
        return overlaps
            .Select(start => $"Bu masada {start.ToOffset(Reports.RevenueReportService.BakuOffset):dd.MM HH:mm} üçün başqa rezerv var.")
            .ToArray();
    }

    public async Task<IReadOnlyList<KitchenReservationDto>> GetKitchenPreviewAsync(
        Guid tenantId, OrderStationFilter? stationFilter, CancellationToken cancellationToken = default)
    {
        var until = DateTimeOffset.UtcNow.AddHours(24);
        var reservations = await _dbContext.Reservations.AsNoTracking()
            .Include(x => x.Items)
            .Where(x => x.TenantId == tenantId
                && (x.Status == ReservationStatus.Confirmed || x.Status == ReservationStatus.Seated)
                && x.SentToKitchenAt == null
                && x.StartsAt < until
                && x.Items.Any())
            .OrderBy(x => x.StartsAt)
            .ToListAsync(cancellationToken);
        if (reservations.Count == 0) return [];

        var lead = await _dbContext.Tenants.Where(x => x.Id == tenantId)
            .Select(x => x.ReservationKitchenLeadMinutes).SingleAsync(cancellationToken);
        var stationByItem = await ResolveStationsAsync(
            tenantId, reservations.SelectMany(x => x.Items).Select(x => x.MenuItemId).Distinct().ToArray(), cancellationToken);
        var dtos = await ToDtosAsync(reservations, cancellationToken);

        return dtos.Select(dto => new KitchenReservationDto(
                dto.Id, dto.TableNumber, dto.CustomerName, dto.PartySize, dto.StartsAt, dto.StartsAt.AddMinutes(-lead), dto.KitchenIssue,
                dto.Items.Where(item => stationFilter is null
                    || stationByItem.GetValueOrDefault(item.MenuItemId) == stationFilter.StationId).ToArray()))
            .Where(dto => dto.Items.Count > 0)
            .ToArray();
    }

    public async Task<IReadOnlyList<ReservationSentNotification>> SendDueToKitchenAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTimeOffset.UtcNow;
        var due = await (
            from reservation in _dbContext.Reservations.AsNoTracking()
            join tenant in _dbContext.Tenants.AsNoTracking() on reservation.TenantId equals tenant.Id
            where (reservation.Status == ReservationStatus.Confirmed || reservation.Status == ReservationStatus.Seated)
                && reservation.SentToKitchenAt == null
                && reservation.Items.Any()
                && reservation.StartsAt <= now.AddMinutes(tenant.ReservationKitchenLeadMinutes)
                && (reservation.EndsAt == null || reservation.EndsAt > now)
            orderby reservation.StartsAt
            select reservation.Id)
            .ToListAsync(cancellationToken);

        var sent = new List<ReservationSentNotification>();
        foreach (var reservationId in due)
        {
            // Hər rezerv ayrıca scope-da: birinin xətası digərlərinin DbContext-ini korlamır.
            await using var scope = _scopeFactory.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<RestaurantDbContext>();
            var orders = scope.ServiceProvider.GetRequiredService<IRestaurantOrderCommandService>();
            try
            {
                var notification = await SendOneAsync(db, orders, reservationId, cancellationToken);
                if (notification is not null) sent.Add(notification);
            }
            catch (InvalidOperationException exception)
            {
                // Masa hələ tutuludur, ərzaq bitib və s. — admin səbəbi görür, növbəti dəfə yenidən cəhd olunur.
                await using var issueScope = _scopeFactory.CreateAsyncScope();
                var issueDb = issueScope.ServiceProvider.GetRequiredService<RestaurantDbContext>();
                var reservation = await issueDb.Reservations.SingleAsync(x => x.Id == reservationId, cancellationToken);
                reservation.ReportKitchenIssue(exception.Message);
                await issueDb.SaveChangesAsync(cancellationToken);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                _logger.LogError(exception, "Reservation {ReservationId} could not be sent to the kitchen.", reservationId);
            }
        }
        return sent;
    }

    private static async Task<ReservationSentNotification?> SendOneAsync(
        RestaurantDbContext db, IRestaurantOrderCommandService orders, Guid reservationId, CancellationToken cancellationToken)
    {
        var reservation = await db.Reservations.AsNoTracking().Include(x => x.Items)
            .SingleAsync(x => x.Id == reservationId, cancellationToken);
        if (!reservation.IsActive || reservation.SentToKitchenAt.HasValue) return null;

        var result = await orders.CreateForReservationAsync(reservation, cancellationToken);
        var customerName = await db.Customers.Where(x => x.Id == reservation.CustomerId)
            .Select(x => x.FirstName + " " + x.LastName).SingleAsync(cancellationToken);
        return new ReservationSentNotification(
            reservation.TenantId, result.WaiterId, result.TableNumber, customerName, reservation.StartsAt,
            reservation.Items.Sum(item => item.Quantity));
    }

    public async Task<IReadOnlyList<Guid>> CloseExpiredAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTimeOffset.UtcNow;
        var expired = await _dbContext.Reservations
            .Where(x => (x.Status == ReservationStatus.Confirmed || x.Status == ReservationStatus.Seated)
                && x.RestaurantOrderId == null
                && x.EndsAt != null && x.EndsAt < now)
            .ToListAsync(cancellationToken);
        foreach (var reservation in expired)
        {
            if (reservation.Status == ReservationStatus.Confirmed) reservation.MarkNoShow();
            else reservation.ExpireSeated(now);
        }
        if (expired.Count > 0) await _dbContext.SaveChangesAsync(cancellationToken);
        return expired.Select(x => x.TenantId).Distinct().ToArray();
    }

    private static decimal AmountToPay(Tenant tenant, Reservation reservation) =>
        reservation.Items.Count == 0
            ? tenant.ReservationDeposit
            : decimal.Round(reservation.ItemsTotal * tenant.ReservationPrepayPercent / 100m, 2, MidpointRounding.AwayFromZero);

    private async Task<Tenant> FindReservableTenantAsync(Guid tenantId, CancellationToken cancellationToken) =>
        await _dbContext.Tenants.AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == tenantId && x.IsActive && x.ReservationsEnabled, cancellationToken)
        ?? throw new InvalidOperationException("Bu restoran onlayn rezerv qəbul etmir.");

    private static void EnsureValidTime(DateTimeOffset startsAt)
    {
        var now = DateTimeOffset.UtcNow;
        if (startsAt < now + MinNotice)
            throw new ArgumentException($"Rezerv ən azı {MinNotice.TotalMinutes:0} dəqiqə sonraya olmalıdır.");
        if (startsAt > now + MaxAhead)
            throw new ArgumentException($"Rezerv ən çox {MaxAhead.TotalDays:0} gün sonraya ola bilər.");
    }

    private IQueryable<Reservation> Overlapping(Guid tenantId, DateTimeOffset start, DateTimeOffset? end) =>
        _dbContext.Reservations.Where(x => x.TenantId == tenantId
            && (x.Status == ReservationStatus.Confirmed || x.Status == ReservationStatus.Seated)
            && (end == null || x.StartsAt < end)
            && (x.EndsAt == null || x.EndsAt > start));

    private async Task<TableAvailabilityDto> FindFreeTablesAsync(
        Tenant tenant, DateTimeOffset startsAt, int partySize, CancellationToken cancellationToken)
    {
        var endsAt = startsAt.AddMinutes(tenant.ReservationDurationMinutes);
        var taken = await Overlapping(tenant.Id, startsAt, endsAt).Select(x => x.TableId).ToListAsync(cancellationToken);

        // Rezerv yaxındadırsa, hazırda oturulan masa da tutulmuş sayılır — müştəri vaxtında qalxmaya bilər.
        if (startsAt < DateTimeOffset.UtcNow.AddMinutes(tenant.ReservationDurationMinutes))
            taken.AddRange(await _dbContext.RestaurantOrders
                .Where(x => x.TenantId == tenant.Id && x.Status == OrderStatus.Open)
                .Select(x => x.TableId)
                .ToListAsync(cancellationToken));

        var free = await _dbContext.Tables.AsNoTracking()
            .Where(x => x.TenantId == tenant.Id && x.IsActive && x.Capacity >= partySize && !taken.Contains(x.Id))
            .OrderBy(x => x.Capacity).ThenBy(x => x.Number)
            .Select(x => new ReservableTableDto(x.Id, x.Number, x.Capacity))
            .ToListAsync(cancellationToken);

        var exact = free.Where(table => table.Capacity == partySize).ToArray();
        if (exact.Length > 0) return new TableAvailabilityDto(true, exact);

        var sizes = free.Select(table => table.Capacity).Distinct().Take(MaxLargerSizes).ToHashSet();
        return new TableAvailabilityDto(false, free.Where(table => sizes.Contains(table.Capacity)).ToArray());
    }

    private async Task<Reservation?> CancelAsync(
        System.Linq.Expressions.Expression<Func<Reservation, bool>> filter,
        Func<Reservation, DateTimeOffset, bool> shouldRefund,
        CancellationToken cancellationToken)
    {
        await using var transaction = await _dbContext.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        try
        {
            var reservation = await _dbContext.Reservations.Include(x => x.Items).SingleOrDefaultAsync(filter, cancellationToken);
            if (reservation is null) return null;

            var now = DateTimeOffset.UtcNow;
            var refund = shouldRefund(reservation, now);
            reservation.Cancel(now, refund);
            await _dbContext.SaveChangesAsync(cancellationToken);
            if (refund && reservation.PaidAmount > 0)
                await _payments.RefundAsync(reservation.PaymentReference, reservation.PaidAmount, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return reservation;
        }
        catch (Exception exception)
        {
            await transaction.DisposeAsync();
            if (IsSerializationConflict(exception))
                throw new InvalidOperationException("Rezerv elə indi dəyişdi. Yenidən cəhd et.");
            throw;
        }
    }

    private async Task<bool> ChangeAsync(
        Guid tenantId, Guid reservationId, Action<Reservation> change, CancellationToken cancellationToken)
    {
        var reservation = await _dbContext.Reservations
            .SingleOrDefaultAsync(x => x.Id == reservationId && x.TenantId == tenantId, cancellationToken);
        if (reservation is null) return false;

        change(reservation);
        await _dbContext.SaveChangesAsync(cancellationToken);
        return true;
    }

    // Sifariş xidməti ilə eyni qayda: yeməyin öz məntəqəsi ?? kateqoriyanın ?? əsas mətbəx; passiv məntəqə sayılmır.
    private async Task<Dictionary<Guid, Guid?>> ResolveStationsAsync(
        Guid tenantId, Guid[] menuItemIds, CancellationToken cancellationToken)
    {
        var active = (await _dbContext.Stations.Where(x => x.TenantId == tenantId && x.IsActive)
            .Select(x => x.Id).ToListAsync(cancellationToken)).ToHashSet();
        var rows = await (
            from item in _dbContext.MenuItems
            join category in _dbContext.MenuCategories on item.MenuCategoryId equals category.Id
            where item.TenantId == tenantId && menuItemIds.Contains(item.Id)
            select new { item.Id, ItemStation = item.StationId, CategoryStation = category.StationId })
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(row => row.Id, row =>
            row.ItemStation.HasValue && active.Contains(row.ItemStation.Value) ? row.ItemStation
            : row.CategoryStation.HasValue && active.Contains(row.CategoryStation.Value) ? row.CategoryStation
            : null);
    }

    private async Task<IReadOnlyList<ReservationDto>> ToDtosAsync(
        IReadOnlyCollection<Reservation> reservations, CancellationToken cancellationToken)
    {
        var tenantIds = reservations.Select(x => x.TenantId).Distinct().ToArray();
        var tableIds = reservations.Select(x => x.TableId).Distinct().ToArray();
        var customerIds = reservations.Select(x => x.CustomerId).Distinct().ToArray();
        var tenants = await _dbContext.Tenants.AsNoTracking().Where(x => tenantIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.RestaurantName, cancellationToken);
        var tables = await _dbContext.Tables.AsNoTracking().Where(x => tableIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Number, cancellationToken);
        var customers = await _dbContext.Customers.AsNoTracking().Where(x => customerIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, cancellationToken);

        return reservations.Select(x => new ReservationDto(
            x.Id, x.TenantId, tenants[x.TenantId], x.TableId, tables[x.TableId],
            $"{customers[x.CustomerId].FirstName} {customers[x.CustomerId].LastName}", customers[x.CustomerId].PhoneNumber,
            x.PartySize, x.StartsAt, x.EndsAt, x.Status, x.Notes, x.FreeCancelUntil,
            x.PaidAmount, x.RefundedAmount, x.PaymentStatus, x.RestaurantOrderId, x.SentToKitchenAt, x.KitchenIssue, x.ItemsTotal,
            x.Items.Select(item => new ReservationLineDto(item.MenuItemId, item.MenuItemName, item.UnitPrice, item.Quantity, item.Notes)).ToArray()))
            .ToArray();
    }

    // Serializable: eyni masanı iki müştəri eyni anda götürəndə Postgres birini 40001 ilə dayandırır.
    private static bool IsSerializationConflict(Exception? exception)
    {
        for (; exception is not null; exception = exception.InnerException)
            if (exception is PostgresException { SqlState: PostgresErrorCodes.SerializationFailure }) return true;
        return false;
    }
}
