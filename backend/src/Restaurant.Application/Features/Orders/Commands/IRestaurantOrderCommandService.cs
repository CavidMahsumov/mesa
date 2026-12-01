using Restaurant.Application.Features.Orders.Dtos;
using Restaurant.Domain.Entities;
using Restaurant.Domain.Enums;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;

namespace Restaurant.Application.Features.Orders.Commands
{
    public interface IRestaurantOrderCommandService
    {
        // stationFilter null = bütün sətirlər; verilibsə yalnız o məntəqənin sətirləri.
        Task<IReadOnlyList<RestaurantOrderDto>> GetOpenAsync(
            Guid tenantId,
            OrderStationFilter? stationFilter = null,
            CancellationToken cancellationToken = default);

        Task<IReadOnlyList<RestaurantOrderDto>> GetOpenForWaiterAsync(
            Guid tenantId,
            Guid waiterId,
            CancellationToken cancellationToken = default);

        Task<CreateRestaurantOrderResult> CreateAsync(
        Guid tenantId,
        Guid waiterId,
        CreateRestaurantOrderRequest request,
        CancellationToken cancellationToken = default);

        // requiredStation verilibsə və sətir başqa məntəqənindirsə UnauthorizedAccessException atılır.
        Task<OrderItemReadyNotification?> MarkItemReadyAsync(
            Guid tenantId,
            Guid orderItemId,
            OrderStationFilter? requiredStation = null,
            CancellationToken cancellationToken = default);

        Task<bool> CancelItemAsync(
            Guid tenantId,
            Guid orderItemId,
            Guid cancelledByUserId,
            CancellationToken cancellationToken = default);

        // Hazır yeməyi səbəblə hesabdan çıxarır; ərzağı itki kimi yazır.
        Task<bool> WriteOffItemAsync(
            Guid tenantId,
            Guid orderItemId,
            Guid adminId,
            string reason,
            CancellationToken cancellationToken = default);

        // waiterId verilibsə, yalnız öz hesabındakı yemək; tapılmasa false.
        Task<bool> SetItemServedAsync(
            Guid tenantId,
            Guid orderItemId,
            Guid? waiterId,
            bool served,
            CancellationToken cancellationToken = default);

        // requiredStation verilibsə və sətir başqa məntəqənindirsə UnauthorizedAccessException atılır.
        Task<bool> MoveItemToStationAsync(
            Guid tenantId,
            Guid orderItemId,
            Guid? stationId,
            OrderStationFilter? requiredStation,
            CancellationToken cancellationToken = default);

        Task<bool> CompleteAsync(
            Guid tenantId,
            Guid orderId,
            Guid? waiterId,
            decimal cashAmount,
            decimal cardAmount,
            CancellationToken cancellationToken = default);

        Task<bool> CancelAsync(
            Guid tenantId,
            Guid orderId,
            Guid cancelledByUserId,
            CancellationToken cancellationToken = default);

        Task<bool> SetServiceChargeAsync(
            Guid tenantId,
            Guid orderId,
            Guid? waiterId,
            bool applied,
            CancellationToken cancellationToken = default);

        Task<bool> ApplyDiscountAsync(
            Guid tenantId,
            Guid orderId,
            Guid adminId,
            DiscountType type,
            decimal value,
            CancellationToken cancellationToken = default);

        Task<bool> RemoveDiscountAsync(
            Guid tenantId,
            Guid orderId,
            CancellationToken cancellationToken = default);

        Task<IReadOnlyList<WaiterOptionDto>> GetActiveWaitersAsync(
            Guid tenantId,
            CancellationToken cancellationToken = default);

        // Masanın bütün açıq hesablarını başqa ofisianta keçirir; açıq hesab yoxdursa null.
        // currentWaiterId verilibsə (ofisiant özü ötürür) və masa onun deyilsə UnauthorizedAccessException atılır.
        Task<TableTransferredNotification?> TransferTableAsync(
            Guid tenantId,
            Guid tableId,
            Guid toWaiterId,
            Guid? currentWaiterId,
            CancellationToken cancellationToken = default);

        Task<CreateRestaurantOrderResult> CreateForCustomerAsync(
            Guid tenantId,
            Guid customerId,
            CreateRestaurantOrderRequest request,
            CancellationToken cancellationToken = default);

        // Rezervdə əvvəlcədən seçilən yeməkləri mətbəxə göndərir. Masada başqa açıq hesab varsa InvalidOperationException atılır.
        Task<CreateRestaurantOrderResult> CreateForReservationAsync(
            Reservation reservation,
            CancellationToken cancellationToken = default);

        // Müştərinin bu masadakı açıq hesabda sifariş etdiyi yeməklər.
        Task<IReadOnlyList<CustomerOrderLineDto>> GetCustomerItemsAsync(
            Guid tenantId,
            Guid tableId,
            Guid customerId,
            CancellationToken cancellationToken = default);
    }
}
