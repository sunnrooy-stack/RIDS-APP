import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/config/formatters.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/models/captain_models.dart';
import '../../../shared/services/captain_providers.dart';

class WalletScreen extends ConsumerStatefulWidget {
  const WalletScreen({super.key});

  @override
  ConsumerState<WalletScreen> createState() => _WalletScreenState();
}

class _WalletScreenState extends ConsumerState<WalletScreen> {
  Map<String, dynamic>? _wallet;
  List<WalletTransaction> _txns = [];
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
          await ref.read(captainApiClientProvider).get(CaptainEndpoints.wallet);
      final list = (res['transactions'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _wallet = res;
          _txns = list
              .map((e) => WalletTransaction.fromJson(e as Map<String, dynamic>))
              .toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: CaptainColors.pureBlack,
      appBar: AppBar(title: const Text('Captain Wallet & Ledger')),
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
                    padding: const EdgeInsets.all(20),
                    decoration: CaptainTheme.cardDecoration(
                      goldAccent: true,
                      radius: 20,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'AVAILABLE WALLET BALANCE',
                          style: TextStyle(
                            color: CaptainColors.gold,
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          CaptainFormatters.inr(
                            _wallet?['availableBalance'] ?? 0,
                            decimals: true,
                          ),
                          style: const TextStyle(
                            color: CaptainColors.white,
                            fontSize: 32,
                            fontWeight: FontWeight.w900,
                          ),
                        ),
                        const Divider(height: 22),
                        Text(
                          'Cash: ${CaptainFormatters.inr(_wallet?['cashCollected'] ?? 0)}  •  Digital: ${CaptainFormatters.inr(_wallet?['digitalPayments'] ?? 0)}',
                          style: const TextStyle(
                            color: CaptainColors.silver,
                            fontSize: 12,
                          ),
                        ),
                        Text(
                          'Platform Charges: ${CaptainFormatters.inr(_wallet?['platformCharges'] ?? 0, decimals: true)}  •  Subscriptions: ${CaptainFormatters.inr(_wallet?['subscriptionPayments'] ?? 0)}',
                          style: const TextStyle(
                            color: CaptainColors.silverMuted,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 20),
                  const Text(
                    'FINANCIAL LEDGER TRANSACTIONS',
                    style: TextStyle(
                      color: CaptainColors.silverMuted,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      letterSpacing: 1.2,
                    ),
                  ),
                  const SizedBox(height: 10),
                  if (_txns.isEmpty)
                    const Text(
                      'No wallet transactions recorded yet.',
                      style: TextStyle(color: CaptainColors.silverMuted),
                    )
                  else
                    for (final t in _txns)
                      Container(
                        margin: const EdgeInsets.only(bottom: 10),
                        decoration: CaptainTheme.cardDecoration(radius: 14),
                        child: ListTile(
                          leading: Icon(
                            t.direction == 'CREDIT'
                                ? Icons.arrow_downward_rounded
                                : Icons.arrow_upward_rounded,
                            color: t.direction == 'CREDIT'
                                ? CaptainColors.neonGreen
                                : CaptainColors.gold,
                          ),
                          title: Text(
                            t.description,
                            style: const TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          subtitle: Text(
                            '${t.txnType} • ${CaptainFormatters.dateTime(t.createdAt)}',
                            style: const TextStyle(
                              color: CaptainColors.silverMuted,
                              fontSize: 11,
                            ),
                          ),
                          trailing: Text(
                            '${t.direction == 'CREDIT' ? '+' : '-'}${CaptainFormatters.inr(t.amount, decimals: true)}',
                            style: TextStyle(
                              color: t.direction == 'CREDIT'
                                  ? CaptainColors.neonGreen
                                  : CaptainColors.gold,
                              fontWeight: FontWeight.w800,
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
