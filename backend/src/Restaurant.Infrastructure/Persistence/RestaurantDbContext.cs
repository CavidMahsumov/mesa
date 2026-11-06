using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using Restaurant.Domain.Entities;
using Restaurant.Infrastructure.Identity;

namespace Restaurant.Infrastructure.Persistence;

public class RestaurantDbContext
    : IdentityDbContext<ApplicationUser, IdentityRole<Guid>, Guid>
{
    public RestaurantDbContext(DbContextOptions<RestaurantDbContext> options)
        : base(options)
    {
    }

    public DbSet<Tenant> Tenants => Set<Tenant>();
    public DbSet<Table> Tables => Set<Table>();
    public DbSet<MenuCategory> MenuCategories => Set<MenuCategory>();
    public DbSet<MenuItem> MenuItems => Set<MenuItem>();
    public DbSet<Ingredient> Ingredients => Set<Ingredient>();
    public DbSet<RecipeItem> RecipeItems => Set<RecipeItem>();
    public DbSet<StockMovement> StockMovements => Set<StockMovement>();
    public DbSet<RestaurantOrder> RestaurantOrders => Set<RestaurantOrder>();
    public DbSet<OrderItem> OrderItems => Set<OrderItem>();
    public DbSet<Station> Stations => Set<Station>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<Customer> Customers => Set<Customer>();
    public DbSet<CustomerRefreshToken> CustomerRefreshTokens => Set<CustomerRefreshToken>();
    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        // Müştərilər: bir nömrə — bir qeyd (qonaq və ya hesab).
        modelBuilder.Entity<Customer>(entity =>
        {
            entity.Ignore(x => x.IsGuest);
            entity.Property(x => x.FirstName).HasMaxLength(Customer.NameMaxLength).IsRequired();
            entity.Property(x => x.LastName).HasMaxLength(Customer.NameMaxLength).IsRequired();
            entity.Property(x => x.PhoneNumber).HasMaxLength(Customer.PhoneMaxLength).IsRequired();
            entity.HasIndex(x => x.PhoneNumber).IsUnique();
        });

        modelBuilder.Entity<CustomerRefreshToken>(entity =>
        {
            entity.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => x.TokenHash).IsUnique();
            entity.HasIndex(x => x.CustomerId);
            entity.HasOne<Customer>()
                .WithMany()
                .HasForeignKey(x => x.CustomerId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RefreshToken>(entity =>
        {
            entity.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
            entity.HasIndex(x => x.TokenHash).IsUnique();
            entity.HasIndex(x => x.UserId);
            entity.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(x => x.UserId)
                .OnDelete(DeleteBehavior.Cascade);
        });
        // Hazırlama məntəqələri (Bar, Qəlyan...). Əsas mətbəx = StationId null.
        modelBuilder.Entity<Station>(entity =>
        {
            entity.Property(x => x.Name)
                .HasMaxLength(Station.NameMaxLength)
                .IsRequired();

            entity.Property(x => x.Icon)
                .HasMaxLength(Station.IconMaxLength);

            entity.HasIndex(x => new { x.TenantId, x.Name })
                .IsUnique();

            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(x => x.TenantId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<MenuCategory>(entity =>
        {
            entity.HasOne<Station>()
                .WithMany()
                .HasForeignKey(x => x.StationId)
                .IsRequired(false)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<ApplicationUser>(entity =>
        {
            entity.HasOne<Station>()
                .WithMany()
                .HasForeignKey(x => x.StationId)
                .IsRequired(false)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<MenuItem>(entity =>
        {
            entity.Property(item => item.Name)
                .HasMaxLength(120)
                .IsRequired();

            entity.Property(item => item.Description)
                .HasMaxLength(500);

            entity.Property(item => item.ImageUrl)
                .HasMaxLength(2048);

            entity.Property(item => item.Price)
                .HasPrecision(10, 2);

            entity.HasOne<MenuCategory>()
                .WithMany()
                .HasForeignKey(item => item.MenuCategoryId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<Station>()
                .WithMany()
                .HasForeignKey(item => item.StationId)
                .IsRequired(false)
                .OnDelete(DeleteBehavior.Restrict);
        });
        modelBuilder.Entity<Ingredient>(entity =>
        {
            entity.Property(x => x.Name)
                .HasMaxLength(120)
                .IsRequired();

            entity.Property(x => x.CurrentQuantity)
                .HasPrecision(18, 4);

            entity.Property(x => x.MinimumQuantity)
                .HasPrecision(18, 4);

            entity.HasIndex(x => new { x.TenantId, x.Name })
                .IsUnique();

            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(x => x.TenantId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<RecipeItem>(entity =>
        {
            entity.Property(x => x.QuantityRequired)
                .HasPrecision(18, 4);

            entity.HasIndex(x => new
            {
                x.TenantId,
                x.MenuItemId,
                x.IngredientId
            }).IsUnique();

            entity.HasOne<MenuItem>()
                .WithMany()
                .HasForeignKey(x => x.MenuItemId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<Ingredient>()
                .WithMany()
                .HasForeignKey(x => x.IngredientId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(x => x.TenantId)
                .OnDelete(DeleteBehavior.Restrict);
        });

        modelBuilder.Entity<StockMovement>(entity =>
        {
            entity.Property(x => x.QuantityChange)
                .HasPrecision(18, 4);

            entity.Property(x => x.Note)
                .HasMaxLength(500);

            entity.HasIndex(x => new
            {
                x.TenantId,
                x.IngredientId,
                x.CreatedAt
            });

            entity.HasOne<Ingredient>()
                .WithMany()
                .HasForeignKey(x => x.IngredientId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(x => x.TenantId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<OrderItem>()
                .WithMany()
                .HasForeignKey(x => x.OrderItemId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasIndex(x => new
            {
                x.OrderItemId,
                x.IngredientId,
                x.Type
            })
            .IsUnique()
            .HasFilter("\"OrderItemId\" IS NOT NULL");
        });

        // Restoranın servis faizi (məs. 10.00).
        modelBuilder.Entity<Tenant>(entity =>
        {
            entity.Property(x => x.ServiceChargePercent)
                .HasPrecision(5, 2);
        });

        modelBuilder.Entity<RestaurantOrder>(entity =>
        {
            entity.Property(x => x.Notes)
                .HasMaxLength(1000);

            entity.Property(x => x.ServiceChargePercent)
                .HasPrecision(5, 2);

            entity.Property(x => x.DiscountValue)
                .HasPrecision(10, 2);

            entity.Property(x => x.SubtotalAmount)
                .HasPrecision(10, 2);

            entity.Property(x => x.DiscountAmount)
                .HasPrecision(10, 2);

            entity.Property(x => x.ServiceChargeAmount)
                .HasPrecision(10, 2);

            entity.Property(x => x.TotalAmount)
                .HasPrecision(10, 2);

            entity.Property(x => x.CashAmount)
                .HasPrecision(10, 2);

            entity.Property(x => x.CardAmount)
                .HasPrecision(10, 2);

            entity.HasIndex(x => new
            {
                x.TenantId,
                x.TableId,
                x.Status
            });

            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(x => x.TenantId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<Table>()
                .WithMany()
                .HasForeignKey(x => x.TableId)
                .OnDelete(DeleteBehavior.Restrict);
            modelBuilder.Entity<Table>(entity =>
            {
                entity.Property(x => x.QrToken).HasMaxLength(64).IsRequired();
                entity.HasIndex(x => x.QrToken).IsUnique();
            });

            entity.HasOne<ApplicationUser>()
                .WithMany()
                .HasForeignKey(x => x.WaiterId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasMany(x => x.Items)
                .WithOne()
                .HasForeignKey(x => x.RestaurantOrderId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.Navigation(x => x.Items)
                .HasField("_items")
                .UsePropertyAccessMode(PropertyAccessMode.Field);
        });

        modelBuilder.Entity<OrderItem>(entity =>
        {
            entity.Property(x => x.MenuItemName)
                .HasMaxLength(120)
                .IsRequired();

            entity.Property(x => x.UnitPrice)
                .HasPrecision(10, 2);

            entity.Property(x => x.Notes)
                .HasMaxLength(500);

            entity.HasIndex(x => new
            {
                x.TenantId,
                x.RestaurantOrderId
            });

            entity.HasOne<Tenant>()
                .WithMany()
                .HasForeignKey(x => x.TenantId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<MenuItem>()
                .WithMany()
                .HasForeignKey(x => x.MenuItemId)
                .OnDelete(DeleteBehavior.Restrict);

            entity.HasOne<Station>()
                .WithMany()
                .HasForeignKey(x => x.StationId)
                .IsRequired(false)
                .OnDelete(DeleteBehavior.Restrict);
        });
    }
}