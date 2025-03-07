extends Area3D

class_name Bullet

# 子弹属性
var speed: float = 15.0
var damage: int = 1
var direction: Vector3 = Vector3.FORWARD
var source: Node = null  # 发射源（玩家或敌人）
var lifetime: float = 5.0  # 子弹最大存活时间

# 信号
signal hit_wall
signal hit_tank

func _ready():
	# 连接碰撞信号
	body_entered.connect(_on_body_entered)
	
	# 设置子弹朝向
	look_at(global_position + direction)

func _physics_process(delta: float) -> void:
	# 移动子弹
	global_position += direction * speed * delta
	
	# 减少生命周期
	lifetime -= delta
	if lifetime <= 0:
		queue_free()

# 碰撞处理
func _on_body_entered(body: Node3D) -> void:
	# 忽略自己的发射源
	if body == source:
		return
	
	# 处理不同类型的碰撞
	if body is PlayerTank:
		_hit_player_tank(body)
	elif body is EnemyTank:
		_hit_enemy_tank(body)
	elif body is StaticBody3D:
		_hit_wall(body)

# 击中玩家坦克
func _hit_player_tank(tank: PlayerTank) -> void:
	# 如果子弹来自敌人，造成伤害
	if source is EnemyTank:
		tank.take_damage(damage)
		emit_signal("hit_tank", tank)
		_explode()

# 击中敌人坦克
func _hit_enemy_tank(tank: EnemyTank) -> void:
	# 如果子弹来自玩家，造成伤害
	if source is PlayerTank:
		tank.take_damage(damage)
		emit_signal("hit_tank", tank)
		_explode()

# 击中墙体
func _hit_wall(wall: StaticBody3D) -> void:
	# 检查墙体是否可破坏
	if wall.has_meta("destructible") and wall.get_meta("destructible"):
		# 如果墙体可破坏，减少墙体生命值
		var wall_health = wall.get_meta("health")
		wall_health -= damage
		
		if wall_health <= 0:
			# 墙体被摧毁
			wall.queue_free()
		else:
			# 更新墙体生命值
			wall.set_meta("health", wall_health)
	
	emit_signal("hit_wall", wall)
	_explode()

# 爆炸效果
func _explode() -> void:
	# 创建爆炸效果
	_create_explosion()
	
	# 移除子弹
	queue_free()

# 创建爆炸效果
func _create_explosion() -> void:
	# 创建爆炸粒子效果
	var explosion = CSGSphere3D.new()
	explosion.radius = 0.3
	explosion.position = global_position
	
	# 设置爆炸材质
	var material = StandardMaterial3D.new()
	material.albedo_color = Color(1.0, 0.7, 0.0)  # 橙黄色
	material.emission_enabled = true
	material.emission = Color(1.0, 0.5, 0.0)
	material.emission_energy_multiplier = 2.0
	explosion.material = material
	
	# 添加到场景
	get_parent().add_child(explosion)
	
	# 创建动画使爆炸消失
	var tween = get_tree().create_tween()
	tween.tween_property(explosion, "scale", Vector3(2, 2, 2), 0.2)
	tween.tween_property(explosion, "scale", Vector3.ZERO, 0.1)
	tween.tween_callback(explosion.queue_free) 
