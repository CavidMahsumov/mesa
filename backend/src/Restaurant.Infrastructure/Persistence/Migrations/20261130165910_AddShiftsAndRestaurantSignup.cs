using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Restaurant.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddShiftsAndRestaurantSignup : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_RestaurantOrders_TableId",
                table: "RestaurantOrders");

            migrationBuilder.DropIndex(
                name: "IX_AspNetUsers_TenantId",
                table: "AspNetUsers");

            migrationBuilder.AddColumn<bool>(
                name: "IsOnShift",
                table: "AspNetUsers",
                type: "boolean",
                nullable: false,
                defaultValue: true);

            migrationBuilder.CreateIndex(
                name: "IX_Tenants_RestaurantCode",
                table: "Tenants",
                column: "RestaurantCode",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_Tables_TenantId_Number",
                table: "Tables",
                columns: new[] { "TenantId", "Number" },
                unique: true,
                filter: "\"IsActive\"");

            migrationBuilder.CreateIndex(
                name: "IX_RestaurantOrders_OneOpenPerTable",
                table: "RestaurantOrders",
                column: "TableId",
                unique: true,
                filter: "\"Status\" = 1");

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUsers_TenantId_NormalizedEmail",
                table: "AspNetUsers",
                columns: new[] { "TenantId", "NormalizedEmail" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_Tenants_RestaurantCode",
                table: "Tenants");

            migrationBuilder.DropIndex(
                name: "IX_Tables_TenantId_Number",
                table: "Tables");

            migrationBuilder.DropIndex(
                name: "IX_RestaurantOrders_OneOpenPerTable",
                table: "RestaurantOrders");

            migrationBuilder.DropIndex(
                name: "IX_AspNetUsers_TenantId_NormalizedEmail",
                table: "AspNetUsers");

            migrationBuilder.DropColumn(
                name: "IsOnShift",
                table: "AspNetUsers");

            migrationBuilder.CreateIndex(
                name: "IX_RestaurantOrders_TableId",
                table: "RestaurantOrders",
                column: "TableId");

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUsers_TenantId",
                table: "AspNetUsers",
                column: "TenantId");
        }
    }
}
