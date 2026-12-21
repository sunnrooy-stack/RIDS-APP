import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/services/app_providers.dart';
import '../../../shared/widgets/rids_logo.dart';

class VehicleSelectionScreen extends ConsumerStatefulWidget {
  const VehicleSelectionScreen({super.key});

  @override
  ConsumerState<VehicleSelectionScreen> createState() =>
      _VehicleSelectionScreenState();
}

class _VehicleSelectionScreenState
    extends ConsumerState<VehicleSelectionScreen> {
  @override
  void initState() {
    super.initState();
    Future.microtask(
      () => ref.read(bookingFlowProvider.notifier).fetchEstimates(),
    );
  }

  @override
  Widget build(BuildContext context) {
    final booking = ref.watch(bookingFlowProvider);
    final selected = booking.selectedEstimate;

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(title: const Text('Choose Your Ride')),
      body: Column(
        children: [
          if (booking.pickup != null && booking.drop != null)
            Container(
              margin: const EdgeInsets.fromLTRB(16, 4, 16, 12),
              padding: const EdgeInsets.all(14),
              decoration: RidsTheme.luxuryCardDecoration(radius: 16),
              child: Column(
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.circle,
                        size: 10,
                        color: RidsColors.neonGreen,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          booking.pickup!.address,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: RidsColors.silver,
                            fontSize: 12,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      const Icon(
                        Icons.square,
                        size: 10,
                        color: RidsColors.white,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text(
                          booking.drop!.address,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: RidsColors.white,
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          Expanded(
            child: booking.isLoading && booking.estimates.isEmpty
                ? const Center(
                    child: CircularProgressIndicator(
                      color: RidsColors.neonGreen,
                    ),
                  )
                : booking.error != null && booking.estimates.isEmpty
                    ? Center(
                        child: Padding(
                          padding: const EdgeInsets.all(24),
                          child: Column(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              const Icon(
                                Icons.error_outline,
                                color: RidsColors.danger,
                                size: 42,
                              ),
                              const SizedBox(height: 12),
                              Text(
                                booking.error!,
                                textAlign: TextAlign.center,
                                style: const TextStyle(color: RidsColors.silver),
                              ),
                              const SizedBox(height: 16),
                              ElevatedButton(
                                onPressed: () => ref
                                    .read(bookingFlowProvider.notifier)
                                    .fetchEstimates(),
                                child: const Text('Retry'),
                              ),
                            ],
                          ),
                        ),
                      )
                    : ListView.separated(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 16,
                          vertical: 4,
                        ),
                        itemCount: booking.estimates.length,
                        separatorBuilder: (_, __) => const SizedBox(height: 12),
                        itemBuilder: (context, index) {
                          final item = booking.estimates[index];
                          final isSelected = booking.selectedCategory ==
                              item.vehicleCategory;
                          return GestureDetector(
                            onTap: () => ref
                                .read(bookingFlowProvider.notifier)
                                .selectVehicle(item.vehicleCategory),
                            child: AnimatedContainer(
                              duration: const Duration(milliseconds: 220),
                              padding: const EdgeInsets.all(14),
                              decoration: RidsTheme.luxuryCardDecoration(
                                highlighted: isSelected,
                                radius: 18,
                              ),
                              child: Row(
                                children: [
                                  RidsVehicleBadge(
                                    category: item.vehicleCategory,
                                    selected: isSelected,
                                    size: 58,
                                  ),
                                  const SizedBox(width: 14),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Row(
                                          children: [
                                            Text(
                                              item.serviceName,
                                              style: const TextStyle(
                                                color: RidsColors.white,
                                                fontSize: 16,
                                                fontWeight: FontWeight.w800,
                                              ),
                                            ),
                                            const SizedBox(width: 8),
                                            const Icon(
                                              Icons.person_outline,
                                              size: 14,
                                              color: RidsColors.silverMuted,
                                            ),
                                            Text(
                                              '${item.capacity}',
                                              style: const TextStyle(
                                                color: RidsColors.silverMuted,
                                                fontSize: 12,
                                              ),
                                            ),
                                          ],
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          '${RidsFormatters.distance(item.distanceKm)} • ${RidsFormatters.duration(item.durationMin)} trip',
                                          style: const TextStyle(
                                            color: RidsColors.silver,
                                            fontSize: 12,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          item.availableDriverCount > 0
                                              ? '${item.availableDriverCount} nearby • ETA ${item.etaMinutes ?? 3} min'
                                              : 'Dispatching on request',
                                          style: TextStyle(
                                            color: item.availableDriverCount > 0
                                                ? RidsColors.neonGreen
                                                : RidsColors.silverMuted,
                                            fontSize: 11,
                                            fontWeight: FontWeight.w600,
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  Column(
                                    crossAxisAlignment: CrossAxisAlignment.end,
                                    children: [
                                      Text(
                                        RidsFormatters.inr(
                                          item.fareBreakdown.finalEstimatedFare,
                                        ),
                                        style: const TextStyle(
                                          color: RidsColors.white,
                                          fontSize: 19,
                                          fontWeight: FontWeight.w800,
                                        ),
                                      ),
                                      if (item.fareBreakdown.discountAmount > 0)
                                        Text(
                                          '-${RidsFormatters.inr(item.fareBreakdown.discountAmount)} off',
                                          style: const TextStyle(
                                            color: RidsColors.neonGreen,
                                            fontSize: 11,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          );
                        },
                      ),
          ),
          SafeArea(
            top: false,
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: const BoxDecoration(
                color: RidsColors.charcoal,
                border: Border(top: BorderSide(color: RidsColors.borderSilver)),
              ),
              child: RidsPrimaryButton(
                label: selected == null
                    ? 'Select Ride'
                    : 'Select ${selected.serviceName} • ${RidsFormatters.inr(selected.fareBreakdown.finalEstimatedFare)}',
                onPressed: selected == null
                    ? null
                    : () => context.push('/booking-confirm'),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
