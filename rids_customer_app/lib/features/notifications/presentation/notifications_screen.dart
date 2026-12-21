import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../../core/constants/api_endpoints.dart';
import '../../../core/theme/rids_theme.dart';
import '../../../core/utils/formatters.dart';
import '../../../shared/models/rids_models.dart';
import '../../../shared/services/app_providers.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() =>
      _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  List<AppNotification> _items = [];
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
          await ref.read(apiClientProvider).get(ApiEndpoints.notifications);
      final list = (res['notifications'] as List?) ?? [];
      if (mounted) {
        setState(() {
          _items = list
              .map((e) => AppNotification.fromJson(e as Map<String, dynamic>))
              .toList();
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _markAllRead() async {
    await ref
        .read(apiClientProvider)
        .post(ApiEndpoints.markAllNotificationsRead);
    _load();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: RidsColors.pureBlack,
      appBar: AppBar(
        title: const Text('Notifications'),
        actions: [
          if (_items.any((n) => !n.isRead))
            TextButton(
              onPressed: _markAllRead,
              child: const Text(
                'Mark all read',
                style: TextStyle(color: RidsColors.neonGreen),
              ),
            ),
        ],
      ),
      body: _loading
          ? const Center(
              child: CircularProgressIndicator(color: RidsColors.neonGreen),
            )
          : _items.isEmpty
              ? const Center(
                  child: Text(
                    'No notifications yet',
                    style: TextStyle(color: RidsColors.silverMuted),
                  ),
                )
              : ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: _items.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 10),
                  itemBuilder: (context, index) {
                    final n = _items[index];
                    return Container(
                      decoration: RidsTheme.luxuryCardDecoration(
                        highlighted: !n.isRead,
                        radius: 16,
                      ),
                      child: ListTile(
                        leading: Icon(
                          n.isRead
                              ? Icons.notifications_none_rounded
                              : Icons.notifications_active_rounded,
                          color: n.isRead
                              ? RidsColors.silverMuted
                              : RidsColors.neonGreen,
                        ),
                        title: Text(
                          n.title,
                          style: TextStyle(
                            color: RidsColors.white,
                            fontWeight:
                                n.isRead ? FontWeight.w500 : FontWeight.w800,
                          ),
                        ),
                        subtitle: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const SizedBox(height: 4),
                            Text(
                              n.body,
                              style: const TextStyle(
                                color: RidsColors.silver,
                                fontSize: 12,
                              ),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              RidsFormatters.dateTime(n.createdAt),
                              style: const TextStyle(
                                color: RidsColors.silverMuted,
                                fontSize: 10,
                              ),
                            ),
                          ],
                        ),
                        onTap: () async {
                          if (!n.isRead) {
                            await ref.read(apiClientProvider).patch(
                                  ApiEndpoints.markNotificationRead(n.id),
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
