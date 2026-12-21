import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/config/api_endpoints.dart';
import '../../../core/config/formatters.dart';
import '../../../core/theme/captain_theme.dart';
import '../../../shared/services/captain_providers.dart';

class CaptainNotificationsScreen extends ConsumerStatefulWidget {
  const CaptainNotificationsScreen({super.key});

  @override
  ConsumerState<CaptainNotificationsScreen> createState() =>
      _CaptainNotificationsScreenState();
}

class _CaptainNotificationsScreenState
    extends ConsumerState<CaptainNotificationsScreen> {
  List<Map<String, dynamic>> _items = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await ref
          .read(captainApiClientProvider)
          .get(CaptainEndpoints.notifications);
      if (mounted) {
        setState(() {
          _items = ((res['notifications'] as List?) ?? [])
              .cast<Map<String, dynamic>>();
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
      appBar: AppBar(title: const Text('Captain Notifications')),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(color: CaptainColors.neonGreen),
            )
          : _items.isEmpty
              ? const Center(
                  child: Text(
                    'No notifications yet',
                    style: TextStyle(color: CaptainColors.silverMuted),
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: _items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (context, idx) {
                    final n = _items[idx];
                    final isRead = n['isRead'] as bool? ?? false;
                    return Container(
                      decoration: CaptainTheme.cardDecoration(
                        highlighted: !isRead,
                        radius: 14,
                      ),
                      child: ListTile(
                        leading: Icon(
                          isRead
                              ? Icons.notifications_none
                              : Icons.notifications_active,
                          color: isRead
                              ? CaptainColors.silverMuted
                              : CaptainColors.gold,
                        ),
                        title: Text(
                          n['title'] as String? ?? '',
                          style: TextStyle(
                            fontWeight:
                                isRead ? FontWeight.w500 : FontWeight.w800,
                          ),
                        ),
                        subtitle: Text(
                          '${n['body']}\n${CaptainFormatters.dateTime(n['createdAt'] as String? ?? '')}',
                          style: const TextStyle(
                            color: CaptainColors.silver,
                            fontSize: 12,
                          ),
                        ),
                        onTap: () async {
                          if (!isRead) {
                            await ref.read(captainApiClientProvider).patch(
                                  CaptainEndpoints.markNotificationRead(
                                    n['id'] as String,
                                  ),
                                );
                            _load();
                          }
                        },
                      ),
                    );
                  },
                ),
    );
  }
}
