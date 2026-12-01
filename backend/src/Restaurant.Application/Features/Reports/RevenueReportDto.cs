using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Reports
{
    public sealed record RevenueReportDto
    (
         DateOnly From,
         DateOnly To,
         RevenueSummaryDto Summary,
         RevenueSummaryDto PreviousPeriod,
         IReadOnlyList<RevenueByDayDto> ByDay,
         IReadOnlyList<RevenueByHourDto> ByHour,
         IReadOnlyList<TopItemDto> TopItems,
         IReadOnlyList<RevenueByWaiterDto> ByWaiter,
         IReadOnlyList<RevenueByStationDto> ByStation
    );
    public sealed record RevenueSummaryDto(
        decimal Revenue,               // dövriyyə: müştərinin real ödədiyi (endirim çıxılıb, servis əlavə olunub)
        int OrderCount,                // bağlanmış hesab sayı
        decimal AverageCheck,          // orta çek
        decimal Subtotal,              // menyu qiyməti ilə cəm (endirimdən əvvəl)
        decimal DiscountTotal,         // verilən endirimlər — ayrıca göstərilir
        int DiscountedOrderCount,      // neçə hesabda endirim olub
        decimal ServiceChargeTotal,    // dövriyyənin servis haqqı hissəsi
        int ServiceChargeOrderCount,   // neçə hesabda servis olub
        int ItemsSold,                 // satılan porsiya sayı
        int CancelledOrderCount,       // ləğv olunmuş sifariş sayı
        decimal CashTotal,             // nağd ödənilən
        decimal CardTotal,             // kartla ödənilən
        decimal PrepaidTotal);         // rezervdə qabaqcadan ödənilib, hesabdan çıxılan

    public sealed record RevenueByDayDto(DateOnly Date,decimal Revenue,int OrderCount);
    public sealed record RevenueByHourDto(int Hour,decimal Revenue,int OrderCount);
    public sealed record TopItemDto(string Name,int Quantity,decimal Revenue);
    public sealed record RevenueByWaiterDto(Guid WaiterId,string WaiterName,int OrderCount,decimal Revenue);
    public sealed record RevenueByStationDto(Guid?StationId,string StationName,string?StationIcon,int Quantity,decimal Revenue);//if station == Null ->>Kitchen
}
