import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/config/formatters.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';

class EarningsScreen extends ConsumerStatefulWidget {
  const EarningsScreen({super.key});

  @override
  ConsumerState<EarningsScreen> createState() => _EarningsScreenState();
}

class _EarningsScreenState extends ConsumerState<EarningsScreen> {
  Map<String, dynamic>? _data;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res =
          await ref.read(captainApiClientProvider).get(CaptainEndpoints.earnings);
      if (mounted) {
        setState(() {
          _data = res;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  void _shareStatement() {
    if (_data == null) return;
    Share.share(
      'RIDS CAPTAIN EARNINGS STATEMENT\n'
      'Today: ${CaptainFormatters.inr(_data!['todayEarnings'] ?? 0)}\n'
      'Weekly: ${CaptainFormatters.inr(_data!['weeklyEarnings'] ?? 0)}\n'
      'Monthly: ${CaptainFormatters.inr(_data!['monthlyEarnings'] ?? 0)}\n'
      'Completed Rides: ${_data!['totalCompletedRides'] ?? 0}\n'
      'Cash Collected: ${CaptainFormatters.inr(_data!['cashCollections'] ?? 0)}\n'
      'Online Payments: ${CaptainFormatters.inr(_data!['onlinePayments'] ?? 0)}\n'
      'Platform Fees: ${CaptainFormatters.inr(_data!['platformFees'] ?? 0)}\n'
      'Net Payable: ${CaptainFormatters.inr(_data!['netPayableEarnings'] ?? 0)}',
    );
  }

  @override
  Widget build(BuildContext context) {
    final series = ((_data?['dailySeries'] as List?) ?? [])
        .cast<Map<String, dynamic>>();
    final statements = ((_data?['statements'] as List?) ?? [])
        .cast<Map<String, dynamic>>();
    final maxDayEarn = series.fold<double>(
      1,
      (prev, e) {
        final v = (e['earnings'] as num? ?? 0).toDouble();
        return v > prev ? v : prev;
      },
    );

    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(
        title: const Text('Earnings Dashboard'),
        actions: [
          IconButton(
            icon: const Icon(Icons.account_balance_wallet_outlined,
                color: CaptainColors.gold),
            onPressed: () => context.push('/wallet'),
          ),
          IconButton(
            icon: const Icon(Icons.download_rounded,
                color: CaptainColors.neonGreen),
            onPressed: _shareStatement,
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        child: _loading
            ? const Center(
                child: CircularProgressIndicator(color: CaptainColors.neonGreen),
              )
            : ListView(
                padding: const EdgeInsets.all(16),
                children: [
                  Container(
                    padding: const EdgeInsets.all(18),
                    decoration: CaptainTheme.cardDecoration(
                      highlighted: true,
                      radius: 20,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'NET PAYABLE EARNINGS',
                          style: TextStyle(
                            color: CaptainColors.silverMuted,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          CaptainFormatters.inr(
                            _data?['netPayableEarnings'] ?? 0,
                            decimals: true,
                          ),
                          style: const TextStyle(
                            color: CaptainColors.neonGreen,
                            fontSize: 34,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Completed Rides: ${_data?['totalCompletedRides'] ?? 0} • Gross: ${CaptainFormatters.inr(_data?['grossEarnings'] ?? 0)}',
                          style: const TextStyle(
                            color: CaptainColors.silver,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  Row(
                    children: [
                      Expanded(
                        child: _MiniMetric(
                          'Today',
                          CaptainFormatters.inr(_data?['todayEarnings'] ?? 0),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _MiniMetric(
                          'This Week',
                          CaptainFormatters.inr(_data?['weeklyEarnings'] ?? 0),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _MiniMetric(
                          'This Month',
                          CaptainFormatters.inr(_data?['monthlyEarnings'] ?? 0),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  // 7-Day Earnings Graph
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: CaptainTheme.cardDecoration(radius: 18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'LAST 7 DAYS EARNINGS',
                          style: TextStyle(
                            color: CaptainColors.gold,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 16),
                        SizedBox(
                          height: 120,
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.end,
                            mainAxisAlignment: MainAxisAlignment.spaceAround,
                            children: series.map((d) {
                              final amt = (d['earnings'] as num? ?? 0).toDouble();
                              final barH = ((amt / maxDayEarn) * 86).clamp(6.0, 86.0);
                              final day = (d['date'] as String).substring(5);
                              return Column(
                                mainAxisAlignment: MainAxisAlignment.end,
                                children: [
                                  Container(
                                    width: 22,
                                    height: barH,
                                    decoration: BoxDecoration(
                                      color: amt > 0
                                          ? CaptainColors.neonGreen
                                          : CaptainColors.border,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    day,
                                    style: const TextStyle(
                                      color: CaptainColors.silverMuted,
                                      fontSize: 10,
                                    ),
                                  ),
                                ],
                              );
                            }).toList(),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: CaptainTheme.cardDecoration(radius: 18),
                    child: Column(
                      children: [
                        _LedgerLine(
                          'Cash Collections',
                          CaptainFormatters.inr(_data?['cashCollections'] ?? 0),
                        ),
                        _LedgerLine(
                          'Online / UPI Payments',
                          CaptainFormatters.inr(_data?['onlinePayments'] ?? 0),
                        ),
                        _LedgerLine(
                          'Platform Fees',
                          '-${CaptainFormatters.inr(_data?['platformFees'] ?? 0, decimals: true)}',
                          color: CaptainColors.warning,
                        ),
                        _LedgerLine(
                          'Subscription Deductions',
                          '-${CaptainFormatters.inr(_data?['subscriptionDeductions'] ?? 0)}',
                          color: CaptainColors.gold,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 18),
                  const Text(
                    'RECENT RIDE STATEMENTS',
                    style: TextStyle(
                      color: CaptainColors.silverMuted,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: 10),
                  for (final s in statements)
                    Container(
                      margin: const EdgeInsets.only(bottom: 8),
                      decoration: CaptainTheme.cardDecoration(radius: 14),
                      child: ListTile(
                        title: Text(
                          '${s['bookingCode']} • ${s['paymentMethod']}',
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                        subtitle: Text(
                          CaptainFormatters.dateTime(
                            s['completedAt'] as String? ?? '',
                          ),
                          style: const TextStyle(
                            color: CaptainColors.silverMuted,
                            fontSize: 11,
                          ),
                        ),
                        trailing: Text(
                          CaptainFormatters.inr(s['fare'] ?? 0),
                          style: const TextStyle(
                            color: CaptainColors.neonGreen,
                            fontWeight: FontWeight.w800,
                            fontSize: 15,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
      ),
    );
  }
}

class _MiniMetric extends StatelessWidget {
  final String label;
  final String value;
  const _MiniMetric(this.label, this.value);

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: CaptainTheme.cardDecoration(radius: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(
              color: CaptainColors.silverMuted,
              fontSize: 11,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: const TextStyle(
              color: CaptainColors.white,
              fontSize: 16,
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      ),
    );
  }
}

class _LedgerLine extends StatelessWidget {
  final String label;
  final String value;
  final Color color;
  const _LedgerLine(this.label, this.value, {this.color = CaptainColors.white});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: CaptainColors.silver)),
          Text(
            value,
            style: TextStyle(color: color, fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}
