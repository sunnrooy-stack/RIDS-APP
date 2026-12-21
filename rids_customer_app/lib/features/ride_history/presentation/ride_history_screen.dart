import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';

class RideHistoryScreen extends ConsumerStatefulWidget {
  const RideHistoryScreen({super.key});

  @override
  ConsumerState<RideHistoryScreen> createState() => _RideHistoryScreenState();
}

class _RideHistoryScreenState extends ConsumerState<RideHistoryScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  final Map<String, List<TripModel>> _cache = {};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 3, vsync: this);
    _tabController.addListener(() {
      if (!_tabController.indexIsChanging) {
        _loadCurrentTab();
      }
    });
    _loadCurrentTab();
  }

  String get _currentTabKey =>
      const ['upcoming', 'completed', 'cancelled'][_tabController.index];

  Future<void> _loadCurrentTab() async {
    setState(() => _loading = true);
    try {
      final res = await ref.read(apiClientProvider).get(
        ApiEndpoints.tripHistory,
        queryParameters: {'tab': _currentTabKey},
      );
      final list = (res['trips'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _cache[_currentTabKey] = list
              .map((e) => TripModel.fromJson(e as Map<String, dynamic>))
              .toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  void dispose() {
    _tabController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final trips = _cache[_currentTabKey] ?? [];

    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(
        title: const Text('My Rides'),
        bottom: TabBar(
          controller: _tabController,
          indicatorColor: RidsColors.neonGreen,
          labelColor: RidsColors.neonGreen,
          unselectedLabelColor: RidsColors.silverMuted,
          tabs: const [
            Tab(text: 'Upcoming'),
            Tab(text: 'Completed'),
            Tab(text: 'Cancelled'),
          ],
        ),
      ),
      body: RefreshIndicator(
        color: RidsColors.neonGreen,
        onRefresh: _loadCurrentTab,
        child: _loading && trips.isEmpty
            ? const Center(
                child: CircularProgressIndicator(color: RidsColors.neonGreen),
              )
            : trips.isEmpty
                ? ListView(
                    children: const [
                      SizedBox(height: 120),
                      Icon(
                        Icons.directions_car_outlined,
                        size: 56,
                        color: RidsColors.silverMuted,
                      ),
                      SizedBox(height: 12),
                      Center(
                        child: Text(
                          'No rides in this category yet',
                          style: TextStyle(color: RidsColors.silverMuted),
                        ),
                      ),
                    ],
                  )
                : ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: trips.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 12),
                    itemBuilder: (context, index) {
                      final t = trips[index];
                      return Container(
                        padding: const EdgeInsets.all(16),
                        decoration: RidsTheme.luxuryCardDecoration(radius: 18),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Text(
                                  '${t.bookingCode} • ${t.vehicleCategory.label}',
                                  style: const TextStyle(
                                    color: RidsColors.neonGreen,
                                    fontWeight: FontWeight.w800,
                                    fontSize: 13,
                                  ),
                                ),
                                Text(
                                  RidsFormatters.inr(
                                    t.fareBreakdown.finalFare ??
                                        t.fareBreakdown.finalEstimatedFare,
                                  ),
                                  style: const TextStyle(
                                    color: RidsColors.white,
                                    fontWeight: FontWeight.w800,
                                    fontSize: 16,
                                  ),
                                ),
                              ],
                            ),
                            const SizedBox(height: 4),
                            Text(
                              '${RidsFormatters.dateTime(t.createdAt)} • ${t.status.displayLabel} • ${t.paymentStatus}',
                              style: const TextStyle(
                                color: RidsColors.silverMuted,
                                fontSize: 11,
                              ),
                            ),
                            const Divider(height: 18),
                            Text(
                              'From: ${t.pickup.address}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: RidsColors.silver,
                                fontSize: 12,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              'To: ${t.drop.address}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: const TextStyle(
                                color: RidsColors.white,
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            if (t.driver != null) ...[
                              const SizedBox(height: 8),
                              Text(
                                'Driver: ${t.driver!.fullName} (${t.driver!.registrationNumber})',
                                style: const TextStyle(
                                  color: RidsColors.silverMuted,
                                  fontSize: 12,
                                ),
                              ),
                            ],
                            const SizedBox(height: 12),
                            Wrap(
                              spacing: 8,
                              runSpacing: 8,
                              children: [
                                if (t.status.isActive)
                                  ActionChip(
                                    label: const Text('Track Live'),
                                    onPressed: () {
                                      ref
                                          .read(bookingFlowProvider.notifier)
                                          .refreshTrip(t.id);
                                      context.push('/tracking/${t.id}');
                                    },
                                  ),
                                ActionChip(
                                  label: const Text('Receipt / Pay'),
                                  onPressed: () =>
                                      context.push('/payments?tripId=${t.id}'),
                                ),
                                if (t.status == TripStatus.tripCompleted &&
                                    !t.hasRating)
                                  ActionChip(
                                    label: const Text('Rate Driver'),
                                    onPressed: () =>
                                        context.push('/rate/${t.id}'),
                                  ),
                                ActionChip(
                                  label: const Text('Rebook'),
                                  onPressed: () {
                                    final flow = ref
                                        .read(bookingFlowProvider.notifier);
                                    flow.setPickup(t.pickup);
                                    flow.setDrop(t.drop);
                                    context.push('/vehicles');
                                  },
                                ),
                                ActionChip(
                                  label: const Text('Report Issue'),
                                  onPressed: () =>
                                      context.push('/support?tripId=${t.id}'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    },
                  ),
      ),
    );
  }
}
