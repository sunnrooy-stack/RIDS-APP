import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/config/formatters.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';

class RideManagementScreen extends ConsumerWidget {
  const RideManagementScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final dispatch = ref.watch(captainDispatchProvider);

    return DefaultTabController(
      length: 5,
      child: Scaffold(
        backgroundColor: CaptainColors.pureBlack,
        appBar: AppBar(
          title: const Text('Ride Management'),
          bottom: const TabBar(
            isScrollable: true,
            indicatorColor: CaptainColors.neonGreen,
            labelColor: CaptainColors.neonGreen,
            unselectedLabelColor: CaptainColors.silverMuted,
            tabs: [
              Tab(text: 'New Requests'),
              Tab(text: 'Active Ride'),
              Tab(text: 'Upcoming'),
              Tab(text: 'Completed'),
              Tab(text: 'Cancelled'),
            ],
          ),
        ),
        body: RefreshIndicator(
          onRefresh: () =>
              ref.read(captainDispatchProvider.notifier).refreshRequests(),
          child: TabBarView(
            children: [
              _RideList(
                rides: dispatch.newRequests,
                emptyText: 'No pending ride requests',
                onTap: (r) => context.push('/incoming-request/${r.id}'),
              ),
              _RideList(
                rides: dispatch.activeRide != null ? [dispatch.activeRide!] : [],
                emptyText: 'No active ride',
                onTap: (_) => context.push('/active-ride'),
              ),
              const _RideList(
                rides: [],
                emptyText: 'No upcoming scheduled assignments',
              ),
              _RideList(
                rides: dispatch.completedRides,
                emptyText: 'No completed rides yet',
              ),
              _RideList(
                rides: dispatch.cancelledRides,
                emptyText: 'No cancelled rides',
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _RideList extends StatelessWidget {
  final List<RideRequestModel> rides;
  final String emptyText;
  final void Function(RideRequestModel)? onTap;

  const _RideList({
    required this.rides,
    required this.emptyText,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    if (rides.isEmpty) {
      return ListView(
        children: [
          const SizedBox(height: 120),
          Center(
            child: Text(
              emptyText,
              style: const TextStyle(color: CaptainColors.silverMuted),
            ),
          ),
        ],
      );
    }

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: rides.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, index) {
        final r = rides[index];
        return GestureDetector(
          onTap: onTap != null ? () => onTap!(r) : null,
          child: Container(
            padding: const EdgeInsets.all(14),
            decoration: CaptainTheme.cardDecoration(radius: 16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Row(
                      children: [
                        Text(
                          '${r.bookingCode} • ${r.vehicleCategory.label}',
                          style: const TextStyle(
                            color: CaptainColors.gold,
                            fontWeight: FontWeight.w800,
                            fontSize: 12,
                          ),
                        ),
                        if (r.assignmentType == 'AUTO_ACCEPT') ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 6,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: CaptainColors.neonGreenSoft,
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: const Text(
                              'AUTO',
                              style: TextStyle(
                                color: CaptainColors.neonGreen,
                                fontSize: 9,
                                fontWeight: FontWeight.w900,
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                    Text(
                      CaptainFormatters.inr(r.estimatedFare),
                      style: const TextStyle(
                        color: CaptainColors.neonGreen,
                        fontWeight: FontWeight.w900,
                        fontSize: 16,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  '${r.customerName} • ${r.status} • ${r.paymentMethod}',
                  style: const TextStyle(
                    color: CaptainColors.silverMuted,
                    fontSize: 11,
                  ),
                ),
                const Divider(height: 16),
                Text(
                  'Pickup: ${r.pickup.address}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: CaptainColors.silver,
                    fontSize: 12,
                  ),
                ),
                Text(
                  'Drop: ${r.drop.address}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    color: CaptainColors.white,
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}
