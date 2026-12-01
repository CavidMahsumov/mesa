using Microsoft.EntityFrameworkCore;
using Restaurant.Application.Features.Reports;
using Restaurant.Domain.Entities;
using Restaurant.Domain.Enums;
using Restaurant.Infrastructure.Features.Stations;
using Restaurant.Infrastructure.Persistence;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Infrastructure.Features.Reports
{
    public class RevenueReportService : IRevenueReportService
    {
        // Bakı UTC+4-dür, yay/qış saatı keçidi yoxdur.
        public static readonly TimeSpan BakuOffset = TimeSpan.FromHours(4);
        // İş günü 06:00-da başlayır: gecə növbəsinin qazancı əvvəlki günə yazılır.
        public static readonly TimeSpan BusinessDayStart=TimeSpan.FromHours(6);

        public const int MaxDays = 365;
        private readonly RestaurantDbContext _dbContext;

        public RevenueReportService(RestaurantDbContext dbContext)
        {
            _dbContext = dbContext;
        }

        public async Task<RevenueReportDto> GetAsync(Guid TenantId, DateOnly From, DateOnly To, CancellationToken cancellationToken = default)
        {
            if (From>To)
            {
                throw new ArgumentException("Start Date must not be after end date");
            }
            var days = To.DayNumber - From.DayNumber + 1;
            if (days > MaxDays)
            {
                throw new ArgumentException($"The period cannot be longer than {MaxDays} days.");
            }

            // Eyni uzunluqda, dərhal əvvəlki dövr — müqayisə üçün.
            var previousTo = From.AddDays(-1);
            var previousFrom = previousTo.AddDays(-(days - 1));

            var (orders, cancelledCount) = await LoadAsync(TenantId, From, To, cancellationToken);
            var (previousOrders, previousCancelledCount) = await LoadAsync(TenantId, previousFrom, previousTo, cancellationToken);

            var items = orders.SelectMany(ActiveItems).ToList();

            // Günlər üzrə: sifarişsiz günlər də 0 ilə siyahıda olur ki, qrafikdə boşluq qalmasın.
            var dayLookup = orders
                .GroupBy(order => BusinessDateOf(order.CompletedAt!.Value))
                .ToDictionary(group => group.Key, group => (Revenue: group.Sum(o => TotalsOf(o).Total), Count: group.Count()));
            var byDay = Enumerable.Range(0, days)
                .Select(offset => From.AddDays(offset))
                .Select(date => dayLookup.TryGetValue(date, out var day)
                    ? new RevenueByDayDto(date, Round(day.Revenue), day.Count)
                    : new RevenueByDayDto(date, 0, 0))
                .ToList();

            // Saatlar üzrə: hesab bağlandığı saata (Bakı vaxtı) yazılır.
            var hourLookup = orders
                .GroupBy(order => ToBaku(order.CompletedAt!.Value).Hour)
                .ToDictionary(group => group.Key, group => (Revenue: group.Sum(o => TotalsOf(o).Total), Count: group.Count()));
            var byHour = Enumerable.Range(0, 24)
                .Select(hour => hourLookup.TryGetValue(hour, out var slot)
                    ? new RevenueByHourDto(hour, Round(slot.Revenue), slot.Count)
                    : new RevenueByHourDto(hour, 0, 0))
                .ToList();

            // Top yeməklər: məbləğ endirimdən əvvəldir — endirim bütün hesaba verilir, ayrı yeməyə yox.
            var topItems = items
                .GroupBy(item => item.MenuItemName)
                .Select(group => new TopItemDto(
                    group.Key,
                    group.Sum(item => item.Quantity),
                    Round(group.Sum(item => item.UnitPrice * item.Quantity))))
                .OrderByDescending(item => item.Quantity)
                .ThenByDescending(item => item.Revenue)
                .Take(10)
                .ToList();

            var waiterIds = orders.Select(order => order.WaiterId).Distinct().ToArray();
            var waiterNames = await _dbContext.Users
                .AsNoTracking()
                .Where(user => user.TenantId == TenantId && waiterIds.Contains(user.Id))
                .ToDictionaryAsync(user => user.Id, user => user.FullName, cancellationToken);
            var byWaiter = orders
                .GroupBy(order => order.WaiterId)
                .Select(group => new RevenueByWaiterDto(
                    group.Key,
                    waiterNames.GetValueOrDefault(group.Key) ?? "Silinmiş işçi",
                    group.Count(),
                    Round(group.Sum(o => TotalsOf(o).Total))))
                .OrderByDescending(waiter => waiter.Revenue)
                .ToList();

            var stationIds = items
                .Where(item => item.StationId.HasValue)
                .Select(item => item.StationId!.Value)
                .Distinct()
                .ToArray();
            var stations = await _dbContext.Stations
                .AsNoTracking()
                .Where(station => station.TenantId == TenantId && stationIds.Contains(station.Id))
                .ToDictionaryAsync(station => station.Id, cancellationToken);
            var byStation = items
                .GroupBy(item => item.StationId)
                .Select(group =>
                {
                    var station = group.Key.HasValue ? stations.GetValueOrDefault(group.Key.Value) : null;
                    return new RevenueByStationDto(
                        group.Key,
                        station?.Name ?? StationGuard.MainKitchenName,
                        group.Key.HasValue ? station?.Icon : StationGuard.MainKitchenIcon,
                        group.Sum(item => item.Quantity),
                        Round(group.Sum(item => item.UnitPrice * item.Quantity)));
                })
                .OrderByDescending(station => station.Revenue)
                .ToList();

            return new RevenueReportDto(
                From,
                To,
                Summarize(orders, cancelledCount),
                Summarize(previousOrders, previousCancelledCount),
                byDay,
                byHour,
                topItems,
                byWaiter,
                byStation);
        }

        private async Task<(List<RestaurantOrder> Completed, int CancelledCount)> LoadAsync(
            Guid tenantId,
            DateOnly from,
            DateOnly to,
            CancellationToken cancellationToken)
        {
            var startUtc = BusinessDayStartUtc(from);
            var endUtc = BusinessDayStartUtc(to.AddDays(1));

            // Yalnız bağlanmış hesablar — pul onlarda alınıb. Gün bağlanma vaxtına görə seçilir.
            var completed = await _dbContext.RestaurantOrders
                .AsNoTracking()
                .Include(order => order.Items)
                .Where(order => order.TenantId == tenantId
                    && order.Status == OrderStatus.Completed
                    && order.CompletedAt >= startUtc
                    && order.CompletedAt < endUtc)
                .ToListAsync(cancellationToken);

            // Ləğv olunanlar dövriyyəyə düşmür, yalnız sayılır.
            var cancelledCount = await _dbContext.RestaurantOrders
                .CountAsync(order => order.TenantId == tenantId
                    && order.Status == OrderStatus.Cancelled
                    && order.CompletedAt >= startUtc
                    && order.CompletedAt < endUtc, cancellationToken);

            return (completed, cancelledCount);
        }

        private static RevenueSummaryDto Summarize(IReadOnlyCollection<RestaurantOrder> orders, int cancelledCount)
        {
            var totals = orders.Select(TotalsOf).ToList();
            var revenue = totals.Sum(total => total.Total);

            return new RevenueSummaryDto(
                Round(revenue),
                orders.Count,
                orders.Count == 0 ? 0 : Round(revenue / orders.Count),
                Round(totals.Sum(total => total.Subtotal)),
                Round(totals.Sum(total => total.Discount)),
                totals.Count(total => total.Discount > 0),
                Round(totals.Sum(total => total.ServiceCharge)),
                totals.Count(total => total.ServiceCharge > 0),
                orders.SelectMany(ActiveItems).Sum(item => item.Quantity),
                cancelledCount,
                Round(orders.Sum(order => order.CashAmount)),
                Round(orders.Sum(order => order.CardAmount)),
                Round(orders.Sum(order => order.PrepaidAmount)));
        }

        // Hesab bağlananda yazılan rəqəmlər oxunur. Servis/endirim funksiyasından əvvəl bağlanmış
        // hesablarda onlar 0-dır — belə hesabları yeməklərdən hesablayırıq (o vaxt endirim/servis yox idi).
        private static OrderTotals TotalsOf(RestaurantOrder order) =>
            order.TotalAmount == 0 && order.SubtotalAmount == 0
                ? order.CalculateTotals()
                : new OrderTotals(order.SubtotalAmount, order.DiscountAmount, order.ServiceChargeAmount, order.TotalAmount);

        private static IEnumerable<OrderItem> ActiveItems(RestaurantOrder order) =>
            order.Items.Where(item => !item.CancelledAt.HasValue);

        // "27 okt" iş günü Bakı vaxtı ilə 27 okt 06:00-da başlayır = UTC 27 okt 02:00.
        private static DateTimeOffset BusinessDayStartUtc(DateOnly businessDate) =>
            new DateTimeOffset(businessDate.ToDateTime(TimeOnly.MinValue) + BusinessDayStart, BakuOffset)
                .ToUniversalTime();

        private static DateTimeOffset ToBaku(DateTimeOffset value) => value.ToOffset(BakuOffset);

        // Bakı vaxtından 6 saat çıxanda tarixin özü iş gününü verir: 28 okt 02:00 → 27 okt 20:00 → "27 okt".
        private static DateOnly BusinessDateOf(DateTimeOffset value) =>
            DateOnly.FromDateTime((ToBaku(value) - BusinessDayStart).DateTime);

        private static decimal Round(decimal value) =>
            decimal.Round(value, 2, MidpointRounding.AwayFromZero);
    }
}
